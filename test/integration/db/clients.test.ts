// CLI-INT-01: client emails are unique per workspace. The same user can reuse
// one in another workspace; inside a workspace the pre-check answers 409, and
// so does a create or update that races it into @@unique([organizationId, email]).
// @covers: /api/clients, /api/clients/[id] (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { describe, expect, it, vi } from "vitest";

import { POST as createClient } from "@/app/api/clients/route";
import { PUT as updateClient } from "@/app/api/clients/[id]/route";

import { createUserWithWorkspace, createWorkspace, db, request, routeParams, signInAs, uid } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const put = (organizationId: string, id: string, body: Record<string, unknown>) =>
  updateClient(request(`/api/clients/${id}?organizationId=${organizationId}`, { method: "PUT", body }), routeParams({ id }));

const post = (organizationId: string, body: Record<string, unknown>) =>
  createClient(request(`/api/clients?organizationId=${organizationId}`, { method: "POST", body }), routeParams({}));

describe("CLI-INT-01 client email uniqueness", () => {
  it("accepts a client email the user already has in another workspace, on create and on update", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const second = await createWorkspace(user);
    signInAs(user);
    const email = `int+client-${uid()}@invosmart.test`;
    const other = `int+client-${uid()}@invosmart.test`;

    expect((await post(organization.id, { name: `Int client ${uid()}`, email })).status).toBe(201);
    expect((await post(second.id, { name: `Int client ${uid()}`, email })).status).toBe(201);

    const target = await (await post(second.id, { name: `Int client ${uid()}`, email: other })).json();
    expect((await put(organization.id, target.data.id, { name: target.data.name, email: other })).status).toBe(404);
    const sibling = await (await post(organization.id, { name: `Int client ${uid()}`, email: `int+client-${uid()}@invosmart.test` })).json();
    expect((await put(organization.id, sibling.data.id, { name: sibling.data.name, email: other })).status).toBe(200);
  });

  it("answers 409 CLIENT_EMAIL_CONFLICT for a duplicate inside one workspace, on create and on update", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const email = `int+client-${uid()}@invosmart.test`;
    expect((await post(organization.id, { name: `Int client ${uid()}`, email })).status).toBe(201);

    const duplicate = await post(organization.id, { name: `Int client ${uid()}`, email });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ code: "CLIENT_EMAIL_CONFLICT", field: "email", error: expect.any(String) });

    const sibling = await (await post(organization.id, { name: `Int client ${uid()}`, email: `int+client-${uid()}@invosmart.test` })).json();
    const reused = await put(organization.id, sibling.data.id, { name: sibling.data.name, email });
    expect(reused.status).toBe(409);
    expect(await reused.json()).toMatchObject({ code: "CLIENT_EMAIL_CONFLICT", field: "email" });
    expect((await db.client.findUniqueOrThrow({ where: { id: sibling.data.id } })).email).not.toBe(email);
  });

  it("answers 409 when the unique index, not the pre-check, catches the duplicate", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const email = `int+client-${uid()}@invosmart.test`;
    const sibling = await (await post(organization.id, { name: `Int client ${uid()}`, email: `int+client-${uid()}@invosmart.test` })).json();
    expect((await post(organization.id, { name: `Int client ${uid()}`, email })).status).toBe(201);

    // Every pre-check misses, as it does for the loser of a race. Patched and
    // restored by hand: mockRestore() on a Prisma delegate leaves it undefined.
    const delegate = db.client;
    const originalFindFirst = delegate.findFirst;
    const answers = [null, sibling.data, null];
    delegate.findFirst = (async () => answers.shift()) as unknown as typeof delegate.findFirst;
    try {
      expect((await post(organization.id, { name: `Int client ${uid()}`, email })).status).toBe(409);
      expect((await put(organization.id, sibling.data.id, { name: sibling.data.name, email })).status).toBe(409);
      expect(answers).toEqual([]);
    } finally {
      delegate.findFirst = originalFindFirst;
    }

    // The connection survives the constraint violations.
    expect((await post(organization.id, { name: `Int client ${uid()}`, email: `int+client-${uid()}@invosmart.test` })).status).toBe(201);
  });
});
