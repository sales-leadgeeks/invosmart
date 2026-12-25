// REG-INT-*: who may create an account when registration is not open to anyone.
// @covers: /api/auth/register (route handler called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as register } from "@/app/api/auth/register/route";
import { admitsNewPeople, mayRegisterWithLink } from "@/lib/auth/registration";
import { clearRateLimiters } from "@/lib/rate-limit";
import { createInvitation, revokeInvitation } from "@/lib/team/members";
import { authOptions } from "@/server/auth";

import { createMember, createUser, createUserWithWorkspace, db, request, resetStub, signInAs, stubRequests, uid, type TestUser } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/after-response", () => ({ afterResponse: (work: () => Promise<unknown>) => void work() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

const newEmail = () => `int+${uid()}@invosmart.test`;
const signUp = async (email: string, invitation?: string) => {
  const response = await register(request("/api/auth/register", { method: "POST", body: { name: "Rani", email, password: "first long password", invitation } }));
  return [response.status, ((await response.json()) as { code?: string }).code];
};
const withGoogle = (email: string) =>
  authOptions.callbacks!.signIn!({
    user: { id: "google-sub", email, name: "Rani" },
    account: { provider: "google", type: "oauth", providerAccountId: "google-sub" },
    profile: { sub: "google-sub", email_verified: true } as never,
  });
const exists = async (email: string) => (await db.user.count({ where: { email } })) === 1;
const inviteTo = async (organizationId: string, inviter: TestUser, email: string) => createInvitation(db, { organizationId, userId: inviter.id }, { email, role: "MEMBER" });

const REFUSED = [403, "REGISTRATION_BY_INVITATION"];
const CLOSED = "/auth/login?error=RegistrationClosed";

/** The workspace of whoever runs the server. */
const operator = async () => {
  const { user, organization } = await createUserWithWorkspace();
  vi.stubEnv("ADMIN_USER_IDS", user.id);
  return { admin: user, id: organization.id };
};

beforeEach(async () => {
  clearRateLimiters();
  signInAs(null);
  await resetStub();
  vi.stubEnv("REGISTRATION", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("REG-INT-01 registering with a password", () => {
  it("needs an invitation, and answers the same for an address that has an account", async () => {
    await operator();
    const [stranger, member] = [newEmail(), await createUser()];
    expect(await signUp(stranger)).toEqual(REFUSED);
    expect(await signUp(member.email)).toEqual(REFUSED);
    expect(await signUp(stranger, "made-up-token")).toEqual(REFUSED);
    expect(await exists(stranger)).toBe(false);
    expect(await stubRequests()).toEqual([]);
  });

  it("works for the invited address only, and not for its owner without the link", async () => {
    const { admin, id } = await operator();
    const [invited, other] = [newEmail(), newEmail()];
    const { token } = await inviteTo(id, admin, invited);
    expect(await signUp(other, token)).toEqual(REFUSED);
    // Only typed in, so it proves nothing.
    expect(await signUp(invited)).toEqual(REFUSED);
    expect(await signUp(invited.toUpperCase(), token)).toEqual([201, undefined]);
    expect([await exists(invited), await exists(other)]).toEqual([true, false]);
  });

  it("does not work with an invitation that was withdrawn, used or has expired", async () => {
    const { admin, id } = await operator();
    const [withdrawn, used, expired] = [newEmail(), newEmail(), newEmail()];
    const invitations = [await inviteTo(id, admin, withdrawn), await inviteTo(id, admin, used), await inviteTo(id, admin, expired)];
    await revokeInvitation(db, { organizationId: id, userId: admin.id }, invitations[0].invitation.id);
    await db.workspaceInvitation.update({ where: { id: invitations[1].invitation.id }, data: { acceptedAt: new Date() } });
    await db.workspaceInvitation.update({ where: { id: invitations[2].invitation.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    for (const [index, email] of [withdrawn, used, expired].entries()) {
      expect(await signUp(email, invitations[index].token), email).toEqual(REFUSED);
      expect(await withGoogle(email), email).toBe(CLOSED);
    }
  });

  it("is open to anyone with REGISTRATION=open, and with nothing that only looks like it", async () => {
    await operator();
    vi.stubEnv("REGISTRATION", "opened");
    expect(await signUp(newEmail())).toEqual(REFUSED);
    vi.stubEnv("REGISTRATION", " Open ");
    expect(await signUp(newEmail())).toEqual([201, undefined]);
  });
});

describe("REG-INT-02 whose invitations count", () => {
  it("those to a workspace of the administrator, not those of the people invited there", async () => {
    const { admin, id } = await operator();
    // Invited once, and like everyone the owner of a workspace of their own.
    const { user: member, organization: theirs } = await createUserWithWorkspace();
    await db.membership.create({ data: { organizationId: id, userId: member.id, role: "MEMBER" } });
    const friend = newEmail();
    const { token } = await inviteTo(theirs.id, member, friend);
    expect(await signUp(friend, token)).toEqual(REFUSED);
    expect(await withGoogle(friend)).toBe(CLOSED);
    expect([await admitsNewPeople(db, id), await admitsNewPeople(db, theirs.id)]).toEqual([true, false]);

    // Being a member of someone else's workspace does not make it the administrator's.
    await db.membership.create({ data: { organizationId: theirs.id, userId: admin.id, role: "ADMIN" } });
    expect(await admitsNewPeople(db, theirs.id)).toBe(false);
    // Someone the administrator lets manage their workspace may invite to it.
    const manager = await createMember(id, "ADMIN");
    const colleague = newEmail();
    expect(await signUp(colleague, (await inviteTo(id, manager, colleague)).token)).toEqual([201, undefined]);
  });

  it("nobody's when the server has no administrator, or the workspace is closed", async () => {
    const { admin, id } = await operator();
    const email = newEmail();
    const { token } = await inviteTo(id, admin, email);
    vi.stubEnv("ADMIN_USER_IDS", "");
    expect(await signUp(email, token)).toEqual(REFUSED);
    vi.stubEnv("ADMIN_USER_IDS", admin.id);
    await db.organization.update({ where: { id }, data: { closedAt: new Date() } });
    expect(await signUp(email, token)).toEqual(REFUSED);
    await db.organization.update({ where: { id }, data: { closedAt: null } });
    expect(await signUp(email, token)).toEqual([201, undefined]);
  });
});

describe("REG-INT-03 a first sign-in with Google", () => {
  it("needs an invitation for that address, and nothing else changes for people with an account", async () => {
    const { admin, id } = await operator();
    const [stranger, invited] = [newEmail(), newEmail()];
    await inviteTo(id, admin, invited);
    expect(await withGoogle(stranger)).toBe(CLOSED);
    expect(await exists(stranger)).toBe(false);
    expect(await withGoogle(invited)).toBe(true);
    await db.workspaceInvitation.updateMany({ where: { email: invited }, data: { revokedAt: new Date() } });
    expect(await withGoogle(invited)).toBe(true);
  });
});

describe("REG-INT-04 the first account of a new server", () => {
  it("needs no invitation; the second does", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRaw`TRUNCATE "User" CASCADE`;
        expect(await mayRegisterWithLink(tx, null, newEmail())).toBe(true);
        await tx.user.create({ data: { email: newEmail(), name: "Owner" } });
        expect(await mayRegisterWithLink(tx, null, newEmail())).toBe(false);
        throw new Error("undo");
      }),
    ).rejects.toThrow("undo");
  });
});
