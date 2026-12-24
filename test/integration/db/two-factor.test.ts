// TFA-INT-*: two-factor set-up and sign-in, recovery codes, and sign-in throttling.
// @covers: /api/account/two-factor, /api/account/two-factor/recovery-codes, /api/account/password/reset (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE as disable, POST as start, PUT as enable } from "@/app/api/account/two-factor/route";
import { POST as renew } from "@/app/api/account/two-factor/recovery-codes/route";
import { POST as reset } from "@/app/api/account/password/reset/route";
import { signInWithPassword } from "@/lib/auth/sign-in";
import { codeAt, fromBase32, stepAt } from "@/lib/auth/totp";
import { issueToken } from "@/lib/auth/tokens";
import { twoFactorSecretTable } from "@/lib/auth/two-factor-secrets";
import { hash } from "@/lib/hash";
import { clearRateLimiters } from "@/lib/rate-limit";
import { reencryptEndpoints } from "@/lib/team/reencrypt-secrets";

import { createUser, db, request, signInAs, uid, type TestUser } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/after-response", () => ({ afterResponse: vi.fn() }));

/** The cookies of one browser; a test switches browsers by replacing the map. */
const browser = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { value: browser.jar.get(name)! } : undefined),
    set: (name: string, value: string) => void browser.jar.set(name, value),
  }),
}));

const PASSWORD = "first long password";
const STEP_MS = 30_000;

const codeFor = (secret: string, offset = 0) => codeAt(fromBase32(secret), stepAt(Date.now()) + offset);

const address = () => `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const send = (path: string, method: string, body: unknown) => request(path, { method, body });
const codeOf = async (response: Response) => [response.status, ((await response.json()) as { code?: string }).code];
const account = (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { recoveryCodes: true } });

const passwordUser = async (): Promise<TestUser> => {
  const user = await createUser();
  await db.user.update({ where: { id: user.id }, data: { password: await hash(PASSWORD) } });
  return user;
};
/** "ok" or the code the sign-in page translates. */
const signIn = (user: { email: string }, { password = PASSWORD, code, ip = address() }: { password?: string; code?: string; ip?: string } = {}) =>
  signInWithPassword(db, { email: user.email, password, ...(code ? { code } : {}) }, ip).then(
    () => "ok",
    (error: Error) => error.message,
  );

const startSetup = async (password = PASSWORD) => start(send("/api/account/two-factor", "POST", { password }));
const enableWith = (code: string) => enable(send("/api/account/two-factor", "PUT", { code }));

/** A signed-in user with two-factor on; its next free code is the one after the current step. */
const twoFactorUser = async () => {
  const user = await passwordUser();
  signInAs(user);
  const { data } = (await (await startSetup()).json()) as { data: { secret: string } };
  const answer = (await (await enableWith(codeFor(data.secret, -1))).json()) as { data: { recoveryCodes: string[] } };
  return { user, secret: data.secret, recoveryCodes: answer.data.recoveryCodes };
};

beforeEach(() => {
  clearRateLimiters();
  browser.jar = new Map();
  signInAs(null);
  // Away from the edge of a step, so a code computed here is still current when it is checked.
  vi.useFakeTimers({ toFake: ["Date"], now: Math.floor(Date.now() / STEP_MS) * STEP_MS + 5_000 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("TFA-INT-01 setting it up", () => {
  it("needs a session, the password and a matching code, and stores no secret in plain text", async () => {
    expect((await startSetup()).status).toBe(401);
    expect((await enableWith("000000")).status).toBe(401);

    const user = await passwordUser();
    signInAs(user);
    expect(await codeOf(await startSetup("wrong password"))).toEqual([403, "WRONG_PASSWORD"]);
    expect(await codeOf(await enableWith("123456"))).toEqual([409, "TWO_FACTOR_NOT_STARTED"]);

    const { data } = (await (await startSetup()).json()) as { data: { secret: string; qrCode: string } };
    expect(data.qrCode).toMatch(/^data:image\/svg\+xml;base64,/);
    // Not on yet: signing in needs no code before one has been confirmed.
    expect(await signIn(user)).toBe("ok");
    expect(await codeOf(await enableWith(codeFor(data.secret, 5)))).toEqual([400, "WRONG_CODE"]);

    const enabled = await enableWith(codeFor(data.secret));
    const { recoveryCodes } = ((await enabled.json()) as { data: { recoveryCodes: string[] } }).data;
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    const stored = JSON.stringify(await account(user.id));
    expect(stored).not.toContain(data.secret);
    for (const code of recoveryCodes) expect(stored).not.toContain(code);
    expect(await codeOf(await startSetup())).toEqual([409, "TWO_FACTOR_ENABLED"]);
  });

  it("is off for a Google account and on a server without the encryption key", async () => {
    signInAs(await createUser());
    expect(await codeOf(await startSetup())).toEqual([409, "ACCOUNT_USES_GOOGLE"]);
    vi.stubEnv("WORKSPACE_NOTIFICATION_ENCRYPTION_KEY", "");
    expect(await codeOf(await startSetup())).toEqual([503, "TWO_FACTOR_NOT_CONFIGURED"]);
  });
});

describe("TFA-INT-02 signing in with a code", () => {
  it("asks for the code only after the right password, and takes each code once", async () => {
    const { user, secret } = await twoFactorUser();
    expect(await signIn(user, { password: "wrong password" })).toBe("CredentialsSignin");
    expect(await signIn(user)).toBe("TwoFactorRequired");
    expect(await signIn(user, { code: codeFor(secret, 5) })).toBe("TwoFactorInvalid");
    // The code that turned two-factor on is used up, and so is everything before it.
    expect(await signIn(user, { code: codeFor(secret, -1) })).toBe("TwoFactorInvalid");

    const code = codeFor(secret);
    const results = await Promise.all([signIn(user, { code }), signIn(user, { code })]);
    expect(results.sort()).toEqual(["TwoFactorInvalid", "ok"]);
    expect(await signIn(user, { code })).toBe("TwoFactorInvalid");
    expect(await signIn(user, { code: codeFor(secret, 1) })).toBe("ok");
  });

  it("takes each recovery code once, however it is typed", async () => {
    const { user, recoveryCodes } = await twoFactorUser();
    const [code, other] = recoveryCodes;
    const results = await Promise.all([signIn(user, { code }), signIn(user, { code: code.toLowerCase().replaceAll("-", " ") })]);
    expect(results.sort()).toEqual(["TwoFactorInvalid", "ok"]);
    expect((await account(user.id)).recoveryCodes).toHaveLength(9);
    expect(await signIn(await passwordUser(), { code: other })).toBe("ok"); // ignored by an account without two-factor
    expect((await account(user.id)).recoveryCodes).toHaveLength(9);
  });

  it("refuses app codes but still takes recovery codes when the encryption key is gone", async () => {
    const { user, secret, recoveryCodes } = await twoFactorUser();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("WORKSPACE_NOTIFICATION_ENCRYPTION_KEY", "ab".repeat(32));
    expect(await signIn(user, { code: codeFor(secret) })).toBe("TwoFactorInvalid");
    expect(await signIn(user, { code: recoveryCodes[0] })).toBe("ok");
  });

  it("survives a rotation of the encryption key", async () => {
    const { user, secret } = await twoFactorUser();
    const oldKey = process.env.WORKSPACE_NOTIFICATION_ENCRYPTION_KEY!;
    vi.stubEnv("WORKSPACE_NOTIFICATION_ENCRYPTION_KEY", "cd".repeat(32));
    vi.stubEnv("WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING", oldKey);
    vi.stubEnv("WORKSPACE_NOTIFICATION_ENCRYPTION_V2_WRITE", "true");
    expect(await reencryptEndpoints({ tables: [twoFactorSecretTable(db as never)], apply: true })).toMatchObject({ failed: 0, skippedConcurrent: 0 });
    vi.stubEnv("WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING", "");
    expect(await signIn(user, { code: codeFor(secret) })).toBe("ok");
  });
});

describe("TFA-INT-03 recovery codes and turning it off", () => {
  it("need the password; new codes replace the old ones", async () => {
    const { user, secret, recoveryCodes } = await twoFactorUser();
    expect(await codeOf(await renew(send("/api/account/two-factor/recovery-codes", "POST", { password: "wrong password" })))).toEqual([403, "WRONG_PASSWORD"]);
    const { data } = (await (await renew(send("/api/account/two-factor/recovery-codes", "POST", { password: PASSWORD }))).json()) as { data: { recoveryCodes: string[] } };
    expect(await signIn(user, { code: recoveryCodes[0] })).toBe("TwoFactorInvalid");
    expect(await signIn(user, { code: data.recoveryCodes[0] })).toBe("ok");

    expect(await codeOf(await disable(send("/api/account/two-factor", "DELETE", { password: "wrong password" })))).toEqual([403, "WRONG_PASSWORD"]);
    expect(await signIn(user)).toBe("TwoFactorRequired");
    expect((await disable(send("/api/account/two-factor", "DELETE", { password: PASSWORD }))).status).toBe(200);
    expect(await account(user.id)).toMatchObject({ twoFactorSecret: null, twoFactorEnabledAt: null, recoveryCodes: [] });
    expect(await signIn(user, { code: codeFor(secret) })).toBe("ok");
    expect(await codeOf(await renew(send("/api/account/two-factor/recovery-codes", "POST", { password: PASSWORD })))).toEqual([409, "TWO_FACTOR_NOT_STARTED"]);
  });
});

describe("TFA-INT-04 resetting the password", () => {
  const resetPassword = async (user: TestUser) => {
    const token = await issueToken(db, { userId: user.id, purpose: "RESET_PASSWORD", email: user.email });
    return reset(send("/api/account/password/reset", "POST", { token, password: "second long password" }));
  };

  it("keeps two-factor on", async () => {
    const { user } = await twoFactorUser();
    expect((await resetPassword(user)).status).toBe(200);
    expect(await signIn(user, { password: "second long password" })).toBe("TwoFactorRequired");
  });

  it("turns it off when the address had never been confirmed: a stranger may have registered it", async () => {
    const { user } = await twoFactorUser();
    await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: null } });
    expect((await resetPassword(user)).status).toBe(200);
    expect(await account(user.id)).toMatchObject({ twoFactorSecret: null, twoFactorEnabledAt: null, recoveryCodes: [] });
    expect(await signIn(user, { password: "second long password" })).toBe("ok");
  });
});

describe("TFA-INT-05 throttling", () => {
  const guess = (user: { email: string }, count: number, ip?: () => string) =>
    Promise.all(Array.from({ length: count }, () => signIn(user, { password: "wrong password", ip: ip?.() })));

  it("stops one address after ten attempts on one account, known or not, and lets it in again after the window", async () => {
    const user = await passwordUser();
    for (const target of [user, { email: `nobody+${uid()}@invosmart.test` }]) {
      const results = await guess(target, 11, () => "10.2.0.1");
      expect(results.filter((result) => result === "CredentialsSignin")).toHaveLength(10);
      expect(results.filter((result) => result === "TooManyAttempts")).toHaveLength(1);
    }
    expect(await signIn(user, { ip: "10.2.0.1" })).toBe("TooManyAttempts");
    expect(await signIn(user, { ip: "10.2.0.2" })).toBe("ok");
    vi.advanceTimersByTime(15 * 60_000);
    expect(await signIn(user, { ip: "10.2.0.1" })).toBe("ok");
  });

  it("starts over after a successful sign-in", async () => {
    const user = await passwordUser();
    await guess(user, 9, () => "10.2.1.1");
    expect(await signIn(user, { ip: "10.2.1.1" })).toBe("ok");
    expect((await guess(user, 9, () => "10.2.1.1")).includes("TooManyAttempts")).toBe(false);
  });

  it("limits guessing from many addresses without keeping the owner's browser out", async () => {
    const user = await passwordUser();
    expect(await signIn(user)).toBe("ok");
    const ownBrowser = browser.jar;

    browser.jar = new Map();
    const results = await guess(user, 60);
    expect(results.filter((result) => result === "TooManyAttempts").length).toBeGreaterThanOrEqual(10);
    expect(await signIn(user)).toBe("TooManyAttempts");
    browser.jar = ownBrowser;
    expect(await signIn(user)).toBe("ok");
    // One log entry for the block, not one per guess.
    await vi.waitFor(async () => {
      const entries = await db.auditLog.findMany({ where: { userId: user.id, action: "AUTH_LOGIN_FAILURE" } });
      expect(entries.filter(({ details }) => (details as { reason: string }).reason === "too_many_attempts")).toHaveLength(1);
    });
  });

  it("does not take another account's or a forged device cookie, nor one from before signing out everywhere", async () => {
    const [user, other] = [await passwordUser(), await passwordUser()];
    await signIn(other);
    const [name, foreign] = [...browser.jar.entries()][0];
    browser.jar = new Map();
    await signIn(user);
    const own = browser.jar.get(name)!;
    await db.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });

    browser.jar = new Map();
    await guess(user, 60);
    for (const cookie of [foreign, own, `${own}x`, "a.b", ""]) {
      browser.jar = new Map([[name, cookie]]);
      expect(await signIn(user), cookie).toBe("TooManyAttempts");
    }
  });

  it("lets the owner in right after a reset, even while the account is under attack", async () => {
    const user = await passwordUser();
    await guess(user, 60);
    const token = await issueToken(db, { userId: user.id, purpose: "RESET_PASSWORD", email: user.email });
    expect((await reset(send("/api/account/password/reset", "POST", { token, password: "second long password" }))).status).toBe(200);
    expect(await signIn(user, { password: "second long password" })).toBe("ok");
  });

  it("allows ten wrong codes an hour from strangers who know the password", async () => {
    const { user, secret } = await twoFactorUser();
    browser.jar = new Map();
    const results = await Promise.all(Array.from({ length: 11 }, () => signIn(user, { code: "000000" })));
    expect(results.filter((result) => result === "TwoFactorInvalid")).toHaveLength(10);
    expect(await signIn(user, { code: codeFor(secret) })).toBe("TooManyAttempts");
    vi.advanceTimersByTime(60 * 60_000);
    expect(await signIn(user, { code: codeFor(secret) })).toBe("ok");
  });

  it("does not give more guesses to someone who resets the password by email again and again", async () => {
    const { user, secret } = await twoFactorUser();
    let wrong = 0;
    for (const password of ["second long password", "third long password", "fourth long password"]) {
      browser.jar = new Map();
      const token = await issueToken(db, { userId: user.id, purpose: "RESET_PASSWORD", email: user.email });
      expect((await reset(send("/api/account/password/reset", "POST", { token, password }))).status).toBe(200);
      for (let count = 0; count < 6; count += 1) if ((await signIn(user, { password, code: "000000" })) === "TwoFactorInvalid") wrong += 1;
      vi.advanceTimersByTime(15 * 60_000);
    }
    expect(wrong).toBe(10);
    vi.advanceTimersByTime(60 * 60_000);
    expect(await signIn(user, { password: "fourth long password", code: codeFor(secret) })).toBe("ok");
  });

  it("answers with a code, never with the error, when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing = { user: { findUnique: () => Promise.reject(new Error("secret host 10.0.0.1")) } } as never;
    await expect(signInWithPassword(failing, { email: "a@invosmart.test", password: PASSWORD }, null)).rejects.toThrow(/^Unavailable$/);
  });
});
