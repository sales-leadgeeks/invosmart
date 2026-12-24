// DEMO-INT-01: `npm run db:seed` fills a workspace that adds up, once.
import { expect, it } from "vitest";

import { verify } from "@/lib/hash";
import { balanceDue } from "@/lib/invoices/ledger";
import { seedDemo } from "@/prisma/demo";

import { db, uid } from "./harness/fixtures";

it("DEMO-INT-01 creates the demo workspace once, with balances that follow from its payments", async () => {
  const login = { email: `demo+${uid()}@example.com`, password: "demo-invosmart" };
  expect(await seedDemo(db, login)).toBe("created");
  const user = await db.user.findUniqueOrThrow({ where: { email: login.email } });
  const organizationId = user.activeOrganizationId!;
  expect(user.emailVerifiedAt).not.toBeNull();
  expect(await verify(login.password, user.password!)).toBe(true);

  const invoices = await db.invoice.findMany({ where: { organizationId }, include: { payments: true, creditNotes: true }, orderBy: { number: "asc" } });
  expect(new Set(invoices.map(({ status }) => status))).toEqual(new Set(["DRAFT", "SENT", "OVERDUE", "PAID"]));
  for (const invoice of invoices) {
    const received = invoice.payments.reduce((sum, { paidAmount }) => sum + paidAmount, 0);
    const credited = invoice.creditNotes.reduce((sum, { amount }) => sum + amount, 0);
    expect(invoice, invoice.number).toMatchObject({ paid: received, credited });
    if (invoice.status === "PAID") expect(received + credited).toBe(invoice.total);
    if (invoice.status === "OVERDUE") expect(balanceDue(invoice)).toBeGreaterThan(0);
  }
  const clients = await db.client.findMany({ where: { organizationId }, select: { email: true } });
  expect(clients.every(({ email }) => email?.endsWith("@example.com"))).toBe(true);
  // Nothing it creates may write to anyone.
  expect(await db.invoiceReminderRule.count({ where: { organizationId, enabled: true } })).toBe(0);
  expect(await db.recurringInvoice.count({ where: { organizationId, autoSend: true } })).toBe(0);

  expect(await seedDemo(db, { ...login, password: "another-password" })).toBe("exists");
  expect(await db.invoice.count({ where: { organizationId } })).toBe(invoices.length);
  expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).password).toBe(user.password);
});
