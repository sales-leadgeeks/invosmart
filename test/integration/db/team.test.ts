// TEAM-INT-*: inviting people, changing roles and removing members, and what
// that does to the API keys they created.
// @covers: /api/workspaces/[id]/invitations, /api/workspaces/[id]/invitations/[invitationId], /api/workspace-invitations/[token]/accept, /api/workspaces/[id]/members, /api/workspaces/[id]/members/[membershipId], /api/workspaces (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as v1Invoices } from "@/app/api/v1/invoices/route";
import { POST as accept } from "@/app/api/workspace-invitations/[token]/accept/route";
import { POST as createWorkspace } from "@/app/api/workspaces/route";
import { GET as list, POST as invite } from "@/app/api/workspaces/[id]/invitations/route";
import { DELETE as revoke } from "@/app/api/workspaces/[id]/invitations/[invitationId]/route";
import { GET as members } from "@/app/api/workspaces/[id]/members/route";
import { DELETE as remove, PATCH as change } from "@/app/api/workspaces/[id]/members/[membershipId]/route";
import { createApiKeyCredentials } from "@/lib/api-keys";
import { clearRateLimiters } from "@/lib/rate-limit";

import { createMember, createUser, createUserWithWorkspace, db, request, routeParams, signInAs, type TestUser } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const base = (id: string, rest: string) => `/api/workspaces/${id}/${rest}`;
const send = (id: string, email: string, role = "MEMBER") => invite(request(base(id, "invitations"), { method: "POST", body: { email, role } }), routeParams({ id }));
const open = (token: string) => accept(request(`/api/workspace-invitations/${token}/accept`, { method: "POST" }), routeParams({ token }));
const patch = (id: string, membershipId: string, role: string) =>
  change(request(base(id, `members/${membershipId}`), { method: "PATCH", body: { role } }), routeParams({ id, membershipId }));
const dismiss = (id: string, membershipId: string) => remove(request(base(id, `members/${membershipId}`), { method: "DELETE" }), routeParams({ id, membershipId }));
const withdraw = (id: string, invitationId: string) => revoke(request(base(id, `invitations/${invitationId}`), { method: "DELETE" }), routeParams({ id, invitationId }));
const codeOf = async (response: Response) => [response.status, (await response.json()).code];
const membershipOf = (organizationId: string, userId: string) => db.membership.findFirstOrThrow({ where: { organizationId, userId } });
const invited = async (id: string, email: string, role?: string) => {
  const response = await send(id, email, role);
  expect(response.status).toBe(201);
  const { data, token } = await response.json();
  return { id: data.id as string, token: token as string };
};

/** An owner with a workspace, and an API key somebody created in it. */
const keyOf = async (organizationId: string, creator: TestUser) => {
  const { token, prefix, secretHash } = createApiKeyCredentials();
  await db.apiKey.create({ data: { organizationId, createdById: creator.id, name: "Key", prefix, secretHash, scopes: ["invoices:read"] } });
  return async () => (await v1Invoices(request("/api/v1/invoices", { headers: { authorization: `Bearer ${token}` } }), routeParams({}))).status;
};

beforeEach(() => clearRateLimiters());

describe("TEAM-INT-01 invitations", () => {
  it("lets the invited address join once, with the role it was given", async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    const guest = await createUser();
    signInAs(owner);
    const { token } = await invited(organization.id, guest.email.toUpperCase(), "VIEWER");
    expect(await db.workspaceInvitation.count({ where: { tokenHash: token } })).toBe(0);
    expect(await codeOf(await send(organization.id, guest.email))).toEqual([409, "INVITATION_PENDING"]);

    signInAs(await createUser());
    expect(await codeOf(await open(token))).toEqual([403, "INVITATION_OTHER_EMAIL"]);
    signInAs(guest);
    const statuses = (await Promise.all([open(token), open(token), open(token)])).map(({ status }) => status).sort();
    expect(statuses).toEqual([200, 409, 409]);
    expect((await membershipOf(organization.id, guest.id)).role).toBe("VIEWER");
    expect(await codeOf(await open("0".repeat(43)))).toEqual([404, "INVITATION_NOT_FOUND"]);
    signInAs(null);
    expect((await open(token)).status).toBe(401);
  });

  it("stops working when it is withdrawn or has expired", async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    const [first, second] = [await createUser(), await createUser()];
    signInAs(owner);
    const withdrawn = await invited(organization.id, first.email);
    const expired = await invited(organization.id, second.email);
    expect((await withdraw(organization.id, withdrawn.id)).status).toBe(204);
    expect(await codeOf(await withdraw(organization.id, withdrawn.id))).toEqual([404, "INVITATION_NOT_FOUND"]);
    await db.workspaceInvitation.update({ where: { id: expired.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });

    signInAs(first);
    expect(await codeOf(await open(withdrawn.token))).toEqual([410, "INVITATION_EXPIRED"]);
    signInAs(second);
    expect(await codeOf(await open(expired.token))).toEqual([410, "INVITATION_EXPIRED"]);
    expect(await db.membership.count({ where: { organizationId: organization.id } })).toBe(1);
  });

  it("never changes the role of a member, the owner above all", async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    const admin = await createMember(organization.id, "ADMIN");
    signInAs(admin);
    expect(await codeOf(await send(organization.id, owner.email, "VIEWER"))).toEqual([409, "ALREADY_MEMBER"]);
    expect(await codeOf(await send(organization.id, "new@invosmart.test", "ADMIN"))).toEqual([403, "ADMIN_NEEDS_OWNER"]);

    // Joined another way after the invitation went out.
    const guest = await createUser();
    const { token } = await invited(organization.id, guest.email, "VIEWER");
    await db.membership.create({ data: { organizationId: organization.id, userId: guest.id, role: "MEMBER" } });
    signInAs(guest);
    expect((await open(token)).status).toBe(200);
    expect((await membershipOf(organization.id, guest.id)).role).toBe("MEMBER");
  });

  it("belongs to managers of the workspace", async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    signInAs(owner);
    const { id } = await invited(organization.id, "somebody@invosmart.test");
    signInAs(await createMember(organization.id, "MEMBER"));
    expect((await send(organization.id, "other@invosmart.test")).status).toBe(403);
    expect((await withdraw(organization.id, id)).status).toBe(403);
    expect((await list(request(base(organization.id, "invitations")), routeParams({ id: organization.id }))).status).toBe(403);
    const stranger = await createUserWithWorkspace();
    signInAs(stranger.user);
    expect((await withdraw(organization.id, id)).status).toBe(404);
    expect((await withdraw(stranger.organization.id, id)).status).toBe(404);
  });
});

describe("TEAM-INT-02 members", () => {
  it("ends the API keys of an admin who is removed or demoted, and of nobody else", async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    const [removed, demoted] = [await createMember(organization.id, "ADMIN"), await createMember(organization.id, "ADMIN")];
    const keys = { owner: await keyOf(organization.id, owner), removed: await keyOf(organization.id, removed), demoted: await keyOf(organization.id, demoted) };
    expect([await keys.owner(), await keys.removed(), await keys.demoted()]).toEqual([200, 200, 200]);

    signInAs(owner);
    expect((await dismiss(organization.id, (await membershipOf(organization.id, removed.id)).id)).status).toBe(200);
    expect((await patch(organization.id, (await membershipOf(organization.id, demoted.id)).id, "MEMBER")).status).toBe(200);
    expect([await keys.owner(), await keys.removed(), await keys.demoted()]).toEqual([200, 401, 401]);
  });

  it("protects the owner, and leaves appointing admins to them", async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    const admin = await createMember(organization.id, "ADMIN");
    const member = await membershipOf(organization.id, (await createMember(organization.id, "MEMBER")).id);
    const own = await membershipOf(organization.id, owner.id);
    signInAs(admin);
    expect(await codeOf(await patch(organization.id, own.id, "MEMBER"))).toEqual([403, "OWNER_ROLE_FIXED"]);
    expect(await codeOf(await dismiss(organization.id, own.id))).toEqual([409, "OWNER_ROLE_FIXED"]);
    expect(await codeOf(await patch(organization.id, member.id, "ADMIN"))).toEqual([403, "ADMIN_NEEDS_OWNER"]);
    expect((await patch(organization.id, member.id, "OWNER")).status).toBe(400);
    signInAs(owner);
    expect((await patch(organization.id, member.id, "ADMIN")).status).toBe(200);
  });

  it("is limited to one's own workspace", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const other = await createUserWithWorkspace();
    const theirs = await membershipOf(other.organization.id, other.user.id);
    signInAs(user);
    expect((await dismiss(organization.id, theirs.id)).status).toBe(404);
    expect((await patch(other.organization.id, theirs.id, "VIEWER")).status).toBe(404);
    expect((await members(request(base(other.organization.id, "members")), routeParams({ id: other.organization.id }))).status).toBe(404);
    const listed = await (await members(request(base(organization.id, "members")), routeParams({ id: organization.id }))).json();
    expect(listed.data).toMatchObject([{ role: "OWNER", user: { email: user.email } }]);
  });
});

describe("TEAM-INT-03 new workspaces", () => {
  it("are owned by who creates them, and limited in number", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const create = (body: unknown) => createWorkspace(request("/api/workspaces", { method: "POST", body }));
    const { data } = await (await create({ name: "Second" })).json();
    expect(data).toMatchObject({ role: "OWNER", organization: { name: "Second" } });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).activeOrganizationId).toBe(data.organizationId);
    expect((await create({ name: " " })).status).toBe(400);
    const statuses = await Promise.all(Array.from({ length: 10 }, async (_, index) => (await create({ name: `More ${index}` })).status));
    expect(statuses).toContain(429);
  });
});
