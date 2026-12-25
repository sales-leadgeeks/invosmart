// ACC-INT-*: registration, confirmed addresses, passwords and sessions.
// @covers: /api/auth/register, /api/account, /api/account/password, /api/account/password/forgot, /api/account/password/reset, /api/account/email, /api/account/email/confirm, /api/account/email/confirmation, /api/account/sessions (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH as updateAccount } from "@/app/api/account/route";
import { PUT as changeEmail } from "@/app/api/account/email/route";
import { POST as confirmEmail } from "@/app/api/account/email/confirm/route";
import { POST as resend } from "@/app/api/account/email/confirmation/route";
import { PUT as changePassword } from "@/app/api/account/password/route";
import { POST as forgot } from "@/app/api/account/password/forgot/route";
import { POST as reset } from "@/app/api/account/password/reset/route";
import { DELETE as revoke } from "@/app/api/account/sessions/route";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as sendEmail } from "@/app/api/invoices/[id]/send-email/route";
import { POST as createRule } from "@/app/api/workspaces/[id]/reminder-rules/route";
import { PATCH as updateRule } from "@/app/api/workspaces/[id]/reminder-rules/[ruleId]/route";
import { refreshToken } from "@/lib/auth/session";
import { hash, verify } from "@/lib/hash";
import { clearRateLimiters } from "@/lib/rate-limit";
import { authOptions } from "@/server/auth";

import { createInvoice, createUser, createUserWithWorkspace, createWorkspace, db, request, resetStub, routeParams, signInAs, stubRequests, uid, type TestUser } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

// Next runs this after the response; here the test decides when.
const later = vi.hoisted(() => ({ work: [] as Array<() => Promise<unknown>> }));
vi.mock("@/lib/after-response", () => ({ afterResponse: (work: () => Promise<unknown>) => void later.work.push(work) }));
const runLater = async () => {
  for (const work of later.work.splice(0)) await work();
};

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

const PASSWORD = "first long password";
const NEXT_PASSWORD = "second long password";
const newEmail = () => `int+${uid()}@invosmart.test`;

const send = (path: string, method: string, body?: unknown, headers?: Record<string, string>) => request(path, { method, body, headers });
const codeOf = async (response: Response) => [response.status, ((await response.json()) as { code?: string }).code];
const account = (id: string) => db.user.findUniqueOrThrow({ where: { id } });
const mailTo = async (email: string) =>
  (await stubRequests()).filter(({ path, json }) => path === "/resend/emails" && json?.to === email).map(({ json }) => json as { subject: string; html: string; text: string });
const tokenIn = ({ text }: { text: string }) => /[?&]token=([\w-]+)/.exec(text)![1];
const lastTokenTo = async (email: string) => tokenIn((await mailTo(email)).at(-1)!);

const passwordUser = async (data: { emailVerifiedAt?: Date | null } = {}): Promise<TestUser> => {
  const user = await createUser();
  await db.user.update({ where: { id: user.id }, data: { password: await hash(PASSWORD), ...data } });
  return user;
};
const signedIn = async (data?: { emailVerifiedAt?: Date | null }) => {
  const user = await passwordUser(data);
  signInAs(user);
  return user;
};
const askReset = async (email: string) => {
  const response = await forgot(send("/api/account/password/forgot", "POST", { email }));
  await runLater();
  return response;
};
const useReset = (token: string, password = NEXT_PASSWORD) => reset(send("/api/account/password/reset", "POST", { token, password }));
const confirm = (token: string) => confirmEmail(send("/api/account/email/confirm", "POST", { token }));

beforeEach(async () => {
  clearRateLimiters();
  later.work.length = 0;
  signInAs(null);
  await resetStub();
});
afterEach(() => vi.unstubAllEnvs());

describe("ACC-INT-01 registration", () => {
  const signUp = (body: Record<string, unknown>, headers?: Record<string, string>) => register(send("/api/auth/register", "POST", body, headers));

  it("sends no text of whoever registers to the address they enter", async () => {
    for (const name of ["Dear customer https://evil.test", "Pay at www.evil.test", "Line\u2028break", "Two\nlines"]) {
      expect((await signUp({ name, email: newEmail(), password: PASSWORD })).status, name).toBe(400);
    }
    const email = newEmail();
    expect((await signUp({ name: "Your account is blocked", email, password: PASSWORD })).status).toBe(201);
    await runLater();
    const [mail] = await mailTo(email);
    expect(mail.text + mail.html).not.toContain("blocked");
  });

  it("remembers the language someone signed up in", async () => {
    const [first, second] = [newEmail(), newEmail()];
    await signUp({ name: "Rani", email: first, password: PASSWORD }, { "accept-language": "id-ID,id;q=0.9,en;q=0.8" });
    // The language chosen on the page wins over the browser's.
    await signUp({ name: "Ann", email: second, password: PASSWORD }, { "accept-language": "id-ID", cookie: "invosmart.locale=en" });
    const languages = await Promise.all([first, second].map(async (email) => (await db.user.findUniqueOrThrow({ where: { email } })).locale));
    expect(languages).toEqual(["id", "en"]);
  });

  it("answers a new and a taken address the same, and tells only the inbox apart", async () => {
    const email = newEmail();
    const first = await signUp({ name: "Rani", email, password: PASSWORD });
    const second = await signUp({ name: "Someone else", email: email.toUpperCase(), password: NEXT_PASSWORD });
    expect([first.status, await first.text()]).toEqual([second.status, await second.text()]);
    await runLater();

    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({ name: "Rani", emailVerifiedAt: null });
    expect(await verify(PASSWORD, user.password)).toBe(true);
    const mails = await mailTo(email);
    expect(mails.map(({ subject }) => subject)).toEqual(["Confirm your email address", "You already have an InvoSmart account"]);
    // The second name comes from a stranger and must not reach the owner's inbox.
    expect(mails[1].text).toContain("Hello Rani,");
    expect(mails[1].text).not.toContain("Someone else");
  });

  it("does not answer a taken address sooner", async () => {
    const { email } = await passwordUser();
    const started = performance.now();
    expect((await signUp({ name: "Rani", email, password: PASSWORD })).status).toBe(201);
    expect(performance.now() - started).toBeGreaterThan(290);
  });

  it("writes the emails in the language of the visitor", async () => {
    const email = newEmail();
    await signUp({ name: "Rani", email, password: PASSWORD }, { "accept-language": "id-ID,id;q=0.9" });
    await runLater();
    expect((await mailTo(email))[0].subject).toBe("Konfirmasi alamat email Anda");
  });

  it.each([
    ["password", { password: "too short" }],
    ["password", { password: "é".repeat(37) }],
    ["email", { email: "nobody" }],
    ["name", { name: " a " }],
  ])("refuses a bad %s and names it", async (field, bad) => {
    const response = await signUp({ name: "Rani", email: newEmail(), password: PASSWORD, ...bad });
    expect(response.status).toBe(400);
    expect(Object.keys((await response.json()).details.fieldErrors)).toEqual([field]);
  });

  it("works without email: the account is created and nothing is sent", async () => {
    vi.stubEnv("RESEND_API_KEY", " ");
    const email = newEmail();
    expect((await signUp({ name: "Rani", email, password: PASSWORD })).status).toBe(201);
    expect((await signUp({ name: "Rani", email, password: PASSWORD })).status).toBe(201);
    await runLater();
    expect(await db.user.count({ where: { email } })).toBe(1);
    expect(await db.accountToken.count({ where: { user: { email } } })).toBe(0);
    expect(await mailTo(email)).toEqual([]);
  });
});

describe("ACC-INT-02 password reset", () => {
  it("answers the same with and without an account", async () => {
    const user = await passwordUser();
    const known = await askReset(user.email);
    const unknown = newEmail();
    const other = await askReset(unknown);
    expect([known.status, await known.text()]).toEqual([200, await other.text()]);
    expect(await mailTo(user.email)).toHaveLength(1);
    expect(await mailTo(unknown)).toEqual([]);
  });

  it("stores only a hash, sets the password once and ends every session", async () => {
    const user = await passwordUser({ emailVerifiedAt: null });
    await askReset(user.email);
    const token = await lastTokenTo(user.email);
    const [stored] = await db.accountToken.findMany({ where: { userId: user.id } });
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(60 * 60 * 1000);

    const statuses = (await Promise.all([useReset(token), useReset(token, "a third long password")])).map(({ status }) => status).sort();
    expect(statuses).toEqual([200, 410]);
    expect(await codeOf(await useReset(token))).toEqual([410, "LINK_EXPIRED"]);
    const after = await account(user.id);
    expect(after.sessionVersion).toBe(1);
    expect(after.emailVerifiedAt).not.toBeNull();
    expect(await verify(PASSWORD, after.password)).toBe(false);
    await runLater();
    expect((await mailTo(user.email)).at(-1)!.subject).toBe("Your InvoSmart password was changed");
  });

  it("ends the access that somebody else set up before the owner first proved the address", async () => {
    const seed = async (emailVerifiedAt: Date | null) => {
      const user = await passwordUser({ emailVerifiedAt });
      const { id: organizationId } = await createWorkspace(user);
      const owned = { organizationId, createdById: user.id };
      await db.apiKey.create({ data: { ...owned, name: "Key", prefix: `inv_live_${uid()}`, secretHash: uid(), scopes: ["invoices:read"] } });
      await db.webhookEndpoint.create({ data: { organizationId, url: "https://hooks.example.test/a", secretCiphertext: "x", events: ["invoice.paid"] } });
      await db.workspaceInvitation.create({ data: { organizationId, email: newEmail(), tokenHash: uid(), expiresAt: new Date(Date.now() + 60_000), invitedById: user.id } });
      await askReset(user.email);
      expect((await useReset(await lastTokenTo(user.email))).status).toBe(200);
      return {
        keys: await db.apiKey.count({ where: { organizationId, revokedAt: null } }),
        webhooks: await db.webhookEndpoint.count({ where: { organizationId, enabled: true } }),
        invitations: await db.workspaceInvitation.count({ where: { organizationId, revokedAt: null } }),
      };
    };
    expect(await seed(null)).toEqual({ keys: 0, webhooks: 0, invitations: 0 });
    // Somebody who proved the address before only forgot the password.
    expect(await seed(new Date())).toEqual({ keys: 1, webhooks: 1, invitations: 1 });
  });

  it("keeps earlier links working until one is used, so nobody can break them by asking again", async () => {
    const user = await passwordUser();
    await askReset(user.email);
    const first = await lastTokenTo(user.email);
    await askReset(user.email);
    const second = await lastTokenTo(user.email);
    expect((await useReset(first)).status).toBe(200);
    expect(await codeOf(await useReset(second))).toEqual([410, "LINK_EXPIRED"]);
  });

  it("refuses an expired link, a link of another kind and one sent to an address the account no longer has", async () => {
    const user = await passwordUser();
    await askReset(user.email);
    const expired = await lastTokenTo(user.email);
    await db.accountToken.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect(await codeOf(await useReset(expired))).toEqual([410, "LINK_EXPIRED"]);
    expect(await codeOf(await confirm(expired))).toEqual([410, "LINK_EXPIRED"]);

    await askReset(user.email);
    const token = await lastTokenTo(user.email);
    expect(await codeOf(await confirm(token))).toEqual([410, "LINK_EXPIRED"]);
    await db.user.update({ where: { id: user.id }, data: { email: newEmail() } });
    expect(await codeOf(await useReset(token))).toEqual([410, "LINK_EXPIRED"]);
    expect((await account(user.id)).sessionVersion).toBe(0);
  });

  it("points an account without a password to Google and never gives it one", async () => {
    const user = await createUser();
    await askReset(user.email);
    expect((await mailTo(user.email)).map(({ subject }) => subject)).toEqual(["Your InvoSmart account uses Google"]);
    expect(await db.accountToken.count({ where: { userId: user.id } })).toBe(0);
  });

  it("sends at most five emails an hour to one address", async () => {
    const user = await passwordUser();
    for (let i = 0; i < 5; i += 1) await askReset(user.email);
    await expect(askReset(user.email)).rejects.toMatchObject({ code: "TOO_MANY_EMAILS" });
    expect(await mailTo(user.email)).toHaveLength(5);
  });

  it("says so when the server has no email, whatever the address", async () => {
    vi.stubEnv("RESEND_FROM_EMAIL", "");
    const user = await passwordUser();
    for (const email of [user.email, newEmail()]) {
      expect(await codeOf(await forgot(send("/api/account/password/forgot", "POST", { email })))).toEqual([503, "ACCOUNT_EMAIL_NOT_CONFIGURED"]);
    }
  });
});

describe("ACC-INT-03 signed-in changes", () => {
  const change = (body: Record<string, unknown>) => changePassword(send("/api/account/password", "PUT", body));

  it("needs a session", async () => {
    const responses = await Promise.all([
      change({ currentPassword: PASSWORD, newPassword: NEXT_PASSWORD }),
      changeEmail(send("/api/account/email", "PUT", { email: newEmail(), password: PASSWORD })),
      resend(send("/api/account/email/confirmation", "POST")),
      revoke(send("/api/account/sessions", "DELETE")),
      updateAccount(send("/api/account", "PATCH", { name: "Rani" })),
    ]);
    expect(responses.map(({ status }) => status)).toEqual([401, 401, 401, 401, 401]);
  });

  it("changes the password with the current one, ends every session and voids reset links", async () => {
    const user = await signedIn();
    await askReset(user.email);
    expect(await codeOf(await change({ currentPassword: "not the password", newPassword: NEXT_PASSWORD }))).toEqual([403, "WRONG_PASSWORD"]);
    expect(await codeOf(await change({ currentPassword: PASSWORD, newPassword: "short" }))).toEqual([400, "INVALID_REQUEST"]);
    expect((await account(user.id)).sessionVersion).toBe(0);

    expect((await change({ currentPassword: PASSWORD, newPassword: NEXT_PASSWORD })).status).toBe(200);
    const after = await account(user.id);
    expect(after.sessionVersion).toBe(1);
    expect(await verify(NEXT_PASSWORD, after.password)).toBe(true);
    expect((await useReset(await lastTokenTo(user.email), "a third long password")).status).toBe(410);
  });

  it("limits guessing the current password", async () => {
    await signedIn();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await change({ currentPassword: `guess ${i}`, newPassword: NEXT_PASSWORD })).status);
    expect(statuses).toEqual([...Array(10).fill(403), 429]);
  });

  it("has no password to change on a Google account", async () => {
    signInAs(await createUser());
    expect(await codeOf(await change({ currentPassword: PASSWORD, newPassword: NEXT_PASSWORD }))).toEqual([409, "ACCOUNT_USES_GOOGLE"]);
  });

  it("changes only the caller's name", async () => {
    const other = await createUser();
    const user = await signedIn();
    expect((await updateAccount(send("/api/account", "PATCH", { name: "  Rani Wijaya " }))).status).toBe(200);
    expect((await updateAccount(send("/api/account", "PATCH", { name: "Rani", id: other.id }))).status).toBe(400);
    expect((await account(user.id)).name).toBe("Rani Wijaya");
    expect((await account(other.id)).name).toBe(other.name);
  });
});

describe("ACC-INT-04 session tokens", () => {
  const signIn = async (user: TestUser) => {
    const { sessionVersion } = await account(user.id);
    return authOptions.callbacks!.jwt!({ token: {}, user: { ...user, sessionVersion } } as never);
  };
  const sessionOf = async (token: Awaited<ReturnType<typeof refreshToken>>) =>
    authOptions.callbacks!.session!({ session: { user: {}, expires: "" }, token: await refreshToken(token) } as never);

  it("stop working with the next request after signing out everywhere", async () => {
    const user = await signedIn();
    const token = await signIn(user);
    expect(await sessionOf(token)).toMatchObject({ user: { id: user.id, email: user.email } });

    expect((await revoke(send("/api/account/sessions", "DELETE"))).status).toBe(200);
    expect(await sessionOf(token)).toEqual({});
    expect(await sessionOf(await signIn(user))).toMatchObject({ user: { id: user.id } });
  });

  it("from before session versions existed keep working until the first revocation", async () => {
    const user = await signedIn();
    expect(await sessionOf({ sub: user.id })).toMatchObject({ user: { id: user.id } });
    await revoke(send("/api/account/sessions", "DELETE"));
    expect(await sessionOf({ sub: user.id })).toEqual({});
  });

  it("of a deleted account are refused", async () => {
    const user = await createUser();
    const token = await signIn(user);
    await db.user.delete({ where: { id: user.id } });
    expect(await sessionOf(token)).toEqual({});
  });
});

describe("ACC-INT-05 confirming and changing the address", () => {
  const ask = (email: string, password = PASSWORD) => changeEmail(send("/api/account/email", "PUT", { email, password }));

  it("confirms the address with the emailed link, without a session", async () => {
    const user = await signedIn({ emailVerifiedAt: null });
    expect((await resend(send("/api/account/email/confirmation", "POST"))).status).toBe(200);
    signInAs(null);
    const token = await lastTokenTo(user.email);
    expect((await confirm(token)).status).toBe(200);
    expect((await account(user.id)).emailVerifiedAt).not.toBeNull();
    expect(await codeOf(await confirm(token))).toEqual([410, "LINK_EXPIRED"]);
  });

  it("changes the address only from the account's own session, and tells the old address", async () => {
    const user = await signedIn();
    const next = newEmail();
    expect(await codeOf(await ask(next, "wrong password"))).toEqual([403, "WRONG_PASSWORD"]);
    expect((await ask(next)).status).toBe(200);
    await runLater();
    expect((await account(user.id)).email).toBe(user.email);

    const token = await lastTokenTo(next);
    for (const visitor of [null, await createUser()]) {
      signInAs(visitor);
      expect(await codeOf(await confirm(token))).toEqual([401, "SIGN_IN_TO_CONFIRM"]);
    }
    signInAs(user);
    expect((await confirm(token)).status).toBe(200);
    expect(await account(user.id)).toMatchObject({ email: next });
    await runLater();
    expect((await mailTo(user.email)).at(-1)!.text).toContain(next);
  });

  it("answers a taken address like a free one", async () => {
    const other = await createUser();
    const user = await signedIn();
    const free = await ask(newEmail());
    const taken = await ask(other.email);
    expect([taken.status, await taken.text()]).toEqual([free.status, await free.text()]);
    await runLater();
    expect((await mailTo(other.email)).map(({ subject }) => subject)).toEqual(["You already have an InvoSmart account"]);
    expect((await account(user.id)).email).toBe(user.email);
  });

  it("refuses the link when the address was taken in the meantime, and keeps the account as it was", async () => {
    const user = await signedIn();
    const next = newEmail();
    await ask(next);
    await runLater();
    await createUser(next);
    expect(await codeOf(await confirm(await lastTokenTo(next)))).toEqual([409, "EMAIL_IN_USE"]);
    expect((await account(user.id)).email).toBe(user.email);
  });
});

describe("ACC-INT-06 emailing clients needs a confirmed address", () => {
  const unconfirmed = async () => {
    const context = await createUserWithWorkspace();
    await db.user.update({ where: { id: context.user.id }, data: { emailVerifiedAt: null } });
    signInAs(context.user);
    return context;
  };

  it("refuses to send an invoice or to start an email reminder until the address is confirmed", async () => {
    const { user, organization } = await unconfirmed();
    const invoice = await createInvoice({ userId: user.id, organizationId: organization.id });
    const mail = () => sendEmail(send(`/api/invoices/${invoice.id}/send-email`, "POST", { to: "client@example.test" }), routeParams({ id: invoice.id }));
    const rule = (channels: string[], enabled = true) =>
      createRule(send(`/api/workspaces/${organization.id}/reminder-rules`, "POST", { name: "Due", offsetDays: 0, channels, enabled }), routeParams({ id: organization.id }));

    expect(await codeOf(await mail())).toEqual([403, "EMAIL_NOT_VERIFIED"]);
    expect(await codeOf(await rule(["EMAIL"]))).toEqual([403, "EMAIL_NOT_VERIFIED"]);
    expect(await codeOf(await rule(["WHATSAPP"]))).toEqual([403, "EMAIL_NOT_VERIFIED"]);
    expect((await rule(["SLACK"])).status).toBe(201);
    const { data: paused } = await (await rule(["EMAIL"], false)).json();
    const enable = () =>
      updateRule(send(`/api/workspaces/${organization.id}/reminder-rules/${paused.id}`, "PATCH", { enabled: true }), routeParams({ id: organization.id, ruleId: paused.id }));
    expect(await codeOf(await enable())).toEqual([403, "EMAIL_NOT_VERIFIED"]);

    await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    expect((await mail()).status).toBe(200);
    expect((await enable()).status).toBe(200);
  });
});
