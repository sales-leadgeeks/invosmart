// AGENT-INT-*: the agents' database client reaches their own tables and nothing else.
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { AgentAccessError, agentDb } from "@/lib/ai/agent-db";

import { AGENT_TABLES } from "./harness/agents";
import { createInvoice, createUserWithWorkspace, db } from "./harness/fixtures";

const models = Prisma.dmmf.datamodel.models;
const delegateOf = (model: string) =>
  (agentDb as unknown as Record<string, Record<string, (args: unknown) => Promise<unknown>>>)[model.charAt(0).toLowerCase() + model.slice(1)];

const OPERATIONS: Array<[operation: string, args: object]> = [
  ["findMany", { take: 1 }],
  ["findFirst", {}],
  ["count", {}],
  ["create", { data: {} }],
  ["createMany", { data: [] }],
  ["updateMany", { data: {} }],
  ["deleteMany", { where: { NOT: {} } }],
];

describe("AGENT-INT-01 the agents' database access", () => {
  it.each(models.map(({ name }) => name).filter((name) => !AGENT_TABLES.includes(name)))("refuses every operation on %s", async (model) => {
    for (const [operation, args] of OPERATIONS) {
      // Appending to the audit log is the one exception, tested below.
      if (model === "AuditLog" && operation === "create") continue;
      await expect(delegateOf(model)[operation](args), `${operation} on ${model}`).rejects.toThrow(AgentAccessError);
    }
  });

  it("allows exactly the tables of the agents, which only lead to each other", async () => {
    for (const model of AGENT_TABLES) await expect(delegateOf(model).findMany({ take: 1 }), model).resolves.toBeInstanceOf(Array);
    const outside = models
      .filter(({ name }) => AGENT_TABLES.includes(name))
      .flatMap(({ name, fields }) => fields.filter(({ kind, type }) => kind === "object" && !AGENT_TABLES.includes(type)).map(({ name: field }) => `${name}.${field}`));
    expect(outside, "a relation out of these tables would let a nested write through").toEqual([]);
  });

  it("refuses raw SQL, also inside a transaction", async () => {
    const raw = agentDb as unknown as typeof db;
    await expect(raw.$queryRaw`SELECT 1`).rejects.toThrow(AgentAccessError);
    await expect(raw.$executeRawUnsafe(`UPDATE "Invoice" SET "status" = 'PAID'`)).rejects.toThrow(AgentAccessError);
    await expect(agentDb.$transaction((tx) => (tx as unknown as typeof db).invoice.deleteMany())).rejects.toThrow(AgentAccessError);
  });

  it("appends to the audit log, but cannot use it to change a user", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const invoice = await createInvoice({ userId: user.id, organizationId: organization.id });
    const entry = { action: "TEST", entity: "Test" };
    const { id } = await agentDb.auditLog.create({ data: { ...entry, userId: user.id } });
    const attempts = [
      { data: { ...entry, user: { connect: { id: user.id } } } },
      { data: { ...entry, userId: user.id }, include: { user: { include: { invoices: true } } } },
      { data: { ...entry, userId: user.id }, select: { user: true } },
    ];
    for (const args of attempts) await expect(agentDb.auditLog.create(args as never)).rejects.toThrow(AgentAccessError);
    await expect((agentDb as unknown as typeof db).auditLog.delete({ where: { id } })).rejects.toThrow(AgentAccessError);
    expect(await db.auditLog.count({ where: { id } })).toBe(1);
    expect(await db.invoice.count({ where: { id: invoice.id } })).toBe(1);
  });
});
