// The demo workspace of `npm run db:seed`: a small design studio with a year of
// history. It goes through the services the app uses, so numbers, taxes, history
// and balances are made the way they are for a real workspace. Every address is
// at example.com, which never receives mail.
import { createClient } from "@/lib/clients/service";
import { addDays, toCalendarDate } from "@/lib/dates";
import type { Db } from "@/lib/db";
import { listCategories } from "@/lib/expenses/categories";
import { createExpense } from "@/lib/expenses/service";
import { hash } from "@/lib/hash";
import { markOverdueInvoices } from "@/lib/invoices";
import { createCreditNote, recordPayment } from "@/lib/invoices/ledger";
import { createInvoice, type InvoiceActor } from "@/lib/invoices/service";
import { createTemplate } from "@/lib/invoices/templates";
import type { PaymentMethod } from "@/lib/payments/methods";
import { createQuote, markQuoteSent, recordDecision } from "@/lib/quotes/service";
import { createReceipt } from "@/lib/receipts/service";
import { createRecurring } from "@/lib/recurring/service";
import { createReminderRule } from "@/lib/reminders/rules";
import { createUserWithPersonalWorkspace, type WorkspaceDatabase } from "@/lib/workspace-provisioning";
import { updateWorkspaceSettings } from "@/lib/workspace-settings";

const DAY = 86_400_000;

type ClientRow = Awaited<ReturnType<typeof createClient>>;

const CLIENTS = [
  { name: "Kopi Tiga", company: "PT Kopi Tiga Rasa", email: "kopi.tiga@example.com", phone: "+62 811 0000 0001", address: "Jl. Cihampelas 12, Bandung", taxId: "01.234.567.8-901.000", currency: "IDR", documentLocale: "id" },
  { name: "Samudra Jaya", company: "CV Samudra Jaya", email: "samudra@example.com", phone: "+62 811 0000 0002", address: "Jl. Pelabuhan 7, Surabaya", taxId: null, currency: "IDR", documentLocale: "id" },
  { name: "Nusantara Digital", company: "PT Nusantara Digital", email: "nusantara@example.com", phone: "+62 811 0000 0003", address: "Jl. Sudirman 88, Jakarta", taxId: "02.345.678.9-012.000", currency: "IDR", documentLocale: "id" },
  { name: "Batik Laras", company: null, email: "batik.laras@example.com", phone: null, address: "Jl. Malioboro 21, Yogyakarta", taxId: null, currency: "IDR", documentLocale: "id" },
  { name: "Acme Studio", company: "Acme Studio Pte. Ltd.", email: "acme@example.com", phone: null, address: "1 Example Road, Singapore", taxId: null, currency: "USD", documentLocale: "en" },
] as const;

const WORK = [
  { name: "Desain logo", price: 3_500_000 },
  { name: "Desain kemasan", price: 4_250_000 },
  { name: "Foto produk", price: 1_750_000 },
  { name: "Pengelolaan media sosial", price: 2_800_000 },
  { name: "Halaman web", price: 6_500_000 },
  { name: "Ilustrasi", price: 900_000 },
] as const;

const COSTS = [
  { vendor: "Studio Sewa Bandung", category: "rent", amount: 2_500_000, taxed: false },
  { vendor: "Internet Kantor", category: "internet", amount: 499_500, taxed: true },
  { vendor: "Langganan aplikasi desain", category: "software", amount: 832_500, taxed: true },
  { vendor: "Toko Kertas", category: "supplies", amount: 315_000, taxed: false },
  { vendor: "Kereta ke Jakarta", category: "travel", amount: 450_000, taxed: false },
] as const;

const PAID_WITH: PaymentMethod[] = ["bank_transfer", "qris", "bank_transfer", "ewallet"];

export type DemoLogin = { email: string; password: string };

/** Creates the demo account with its workspace. Does nothing when the account exists. */
export const seedDemo = async (db: Db, { email, password }: DemoLogin, now = new Date()): Promise<"created" | "exists"> => {
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return "exists";

  const user = await createUserWithPersonalWorkspace<{ id: string }>({ email, name: "Rani Wijaya", password: await hash(password), emailVerifiedAt: now }, db as unknown as WorkspaceDatabase);
  const actor: InvoiceActor & { organizationId: string } = { userId: user.id, organizationId: user.activeOrganizationId!, source: "demo" };
  await updateWorkspaceSettings(db, actor, { name: "Studio Rani", address: "Jl. Braga 45, Bandung 40111", email: "studio.rani@example.com", phone: "+62 811 0000 0000", taxId: "03.456.789.0-123.000" });

  const clients: ClientRow[] = [];
  for (const client of CLIENTS) clients.push(await createClient(db, actor, { ...client, notes: null }));
  const [, , , , acme] = clients;

  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const pay = (invoice: { id: string }, amount: number, paidAt: Date, method: PaymentMethod = "bank_transfer") => recordPayment(db, actor, invoice.id, { amount, paidAt, method });

  const abroad = { client: acme.name, clientId: acme.id, currency: "USD", taxes: [], status: "SENT" as const };

  // Oldest first, so numbers follow the dates. One invoice every 11 days for a year.
  let lastPayment = "";
  for (let age = 363; age >= 0; age -= 11) {
    const step = age / 11;
    if (age === 55) {
      const guidelines = await createInvoice(db, actor, { ...abroad, items: [{ name: "Brand guidelines", qty: 1, price: 85_000 }], dueAt: ago(46).toISOString(), issuedAt: ago(60) });
      await pay(guidelines, guidelines.total, ago(48));
    }
    if (age === 0) await createInvoice(db, actor, { ...abroad, items: [{ name: "Icon set", qty: 24, price: 1_500 }], dueAt: ago(-20).toISOString(), issuedAt: ago(4) });
    const client = clients[step % 4];
    const item = WORK[(step * 5) % WORK.length];
    const issuedAt = ago(age);
    const invoice = await createInvoice(db, actor, {
      client: client.name,
      clientId: client.id,
      currency: "IDR",
      items: [{ ...item, qty: 1 + (step % 2) }],
      dueAt: ago(age - 14).toISOString(),
      status: age < 11 ? "DRAFT" : "SENT",
      issuedAt,
    });
    // Older ones are paid; the latest are open, partly paid or late.
    if (age > 66) lastPayment = (await pay(invoice, invoice.total, ago(age - 5 - (step % 12)), PAID_WITH[step % PAID_WITH.length])).payment.id;
    else if (age === 22) await pay(invoice, invoice.total, now);
    else if (age === 44) await pay(invoice, Math.round(invoice.total / 2), ago(30));
    else if (age === 55) await createCreditNote(db, actor, invoice.id, { amount: 500_000, reason: "Revisi dibatalkan" });
  }

  await markOverdueInvoices(db, { organizationId: actor.organizationId }, now);
  await createReceipt(db, { paymentId: lastPayment, organizationId: actor.organizationId, positionPreset: "bottom_right", stampCompanySealEnabled: false, stampPaidEnabled: true, signatureEnabled: false, actor: email });

  const { timeZone } = await db.organization.findUniqueOrThrow({ where: { id: actor.organizationId }, select: { timeZone: true } });
  const today = toCalendarDate(now, timeZone);
  const categories = new Map((await listCategories(db, actor.organizationId)).map(({ key, id }) => [key, id]));
  for (let month = 11; month >= 0; month -= 1) {
    for (const [index, { vendor, category, amount, taxed }] of COSTS.entries()) {
      await createExpense(db, actor, { source: "manual", vendor, categoryId: categories.get(category)!, clientId: null, currency: "IDR", amount, tax: taxed ? Math.round((amount * 11) / 111) : 0, note: null, spentOn: addDays(today, -(month * 30 + index * 4)) }, now);
    }
  }

  const quote = (client: ClientRow, item: (typeof WORK)[number], issued: number, valid: number) =>
    createQuote(db, actor, { client: client.name, clientId: client.id, currency: "IDR", items: [{ ...item, qty: 1 }], issuedOn: addDays(today, -issued), validUntil: addDays(today, valid) }, now);
  const accepted = await quote(clients[0], WORK[4], 12, 18);
  await markQuoteSent(db, actor, accepted.id, null, now);
  await recordDecision(db, actor, accepted.id, { decision: "ACCEPTED" }, now);
  await markQuoteSent(db, actor, (await quote(clients[2], WORK[1], 5, 25)).id, null, now);
  await quote(clients[3], WORK[2], 0, 30);

  await createRecurring(db, actor, { client: clients[1].name, clientId: clients[1].id, currency: "IDR", items: [{ ...WORK[3], qty: 1 }], frequency: "monthly", startOn: addDays(today, 7), dueInDays: 14, autoSend: false });
  await createTemplate(db, actor, { name: "Paket konten bulanan", client: clients[1].name, clientId: clients[1].id, currency: "IDR", items: [{ ...WORK[3], qty: 1 }, { ...WORK[2], qty: 2 }] });
  // Off, so the demo never tries to message anyone.
  await createReminderRule(db, actor, { name: "Tiga hari terlambat", offsetDays: 3, channels: ["EMAIL"], enabled: false });
  return "created";
};
