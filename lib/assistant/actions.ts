import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { assertMayEmailClients } from "@/lib/auth/confirmed-email";
import { createClient } from "@/lib/clients/service";
import { endOfDay, toInstant } from "@/lib/dates";
import { isEmailConfigured } from "@/lib/email/send";
import { DomainError } from "@/lib/errors";
import { createFormatter } from "@/lib/i18n/format";
import { documentColumns } from "@/lib/invoices/documents";
import { balanceDue, isOpenStatus, recordPayment } from "@/lib/invoices/ledger";
import { sendInvoice } from "@/lib/invoices/send";
import { createInvoice } from "@/lib/invoices/service";
import { fitsCurrency, formatMoney, isSupportedCurrency, MAX_MONEY, toMinorUnits } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/payments/methods";
import { ClientCreateSchema, InvoiceFormSchema } from "@/lib/schemas";

import { ToolError, type AssistantContext } from "./context";
import { day, findInvoice } from "./tools";

export const FACTS = ["client", "company", "email", "phone", "invoice", "items", "subtotal", "tax", "total", "amount", "method", "date", "dueOn", "notes"] as const;
/** One line of what the member confirms. The server writes it from its own data, never from the model's words. */
export type Fact = { label: (typeof FACTS)[number]; value: string };

type Proposal<Input> = { input: Input; facts: Fact[] };

type Action<Args extends z.ZodType, Input extends z.ZodType> = {
  description: string;
  args: Args;
  /** Checks the request against the data and describes what would happen. Changes nothing. */
  propose: (context: AssistantContext, args: z.output<Args>) => Promise<Proposal<z.input<Input>>>;
  /** What `propose` stored; read again before it is used. */
  input: Input;
  /** Runs after the member confirmed, with the same services and checks as the pages. Returns where the result is. */
  run: (context: AssistantContext, input: z.output<Input>) => Promise<string>;
};
const action = <Args extends z.ZodType, Input extends z.ZodType>(definition: Action<Args, Input>) => definition;

const amountIn = (value: number, currency: string): number => {
  if (!fitsCurrency(value, currency)) throw new ToolError(`${value} has more decimals than ${currency} allows`);
  const minor = toMinorUnits(value, currency);
  if (minor > MAX_MONEY) throw new ToolError("The amount is too large");
  return minor;
};

/** The saved client a name stands for. Several matches are a question for the member, not a guess. */
const resolveClient = async ({ db, scope }: AssistantContext, name: string) => {
  const named = (match: Prisma.StringFilter) => db.client.findMany({ where: { ...scope, name: { ...match, mode: "insensitive" } }, take: 6, orderBy: { name: "asc" } });
  const exact = await named({ equals: name });
  const found = exact.length > 0 ? exact : await named({ contains: name });
  if (found.length > 1) throw new ToolError(`Several clients match "${name}": ${found.map((client) => client.name).join("; ")}. Ask which one is meant.`);
  return found.at(0) ?? null;
};

/** The invoice must still be what the member saw when they confirmed. */
const reload = async ({ db, scope }: AssistantContext, { invoiceId, updatedAt }: { invoiceId: string; updatedAt: string }) => {
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, ...scope } });
  if (!invoice || invoice.updatedAt.toISOString() !== updatedAt) {
    throw new DomainError("ASSISTANT_PROPOSAL_STALE", "The invoice changed after this was proposed", 409);
  }
  return invoice;
};

const invoiceReference = { invoiceId: z.string(), updatedAt: z.string() };

export const ACTIONS = {
  create_invoice_draft: action({
    description: "Prepares a new draft invoice. Prices are for one unit, in the currency's main unit. The workspace's default taxes are added. `dueOn` only if the user gave a date or a term.",
    args: z
      .object({
        client: z.string().trim().min(1).max(200),
        items: z.array(z.object({ name: z.string().trim().min(1).max(200), qty: z.number().int().positive().max(1_000_000), price: z.number().finite().nonnegative() }).strict()).min(1).max(50),
        currency: z.string().trim().toUpperCase().length(3).optional(),
        dueOn: day.optional(),
        notes: z.string().trim().max(2_000).optional(),
      })
      .strict(),
    input: InvoiceFormSchema,
    propose: async (context, { client: name, items, currency: requested, dueOn, notes }) => {
      const { defaults, today, locale } = context;
      const client = await resolveClient(context, name);
      const currency = requested ?? client?.currency ?? defaults.currency;
      if (!isSupportedCurrency(currency)) throw new ToolError(`${currency} is not supported`);
      if (dueOn && dueOn < today) throw new ToolError("The due date is in the past");
      const input = {
        client: client?.name ?? name,
        clientId: client?.id ?? null,
        currency,
        items: items.map((item) => ({ ...item, price: amountIn(item.price, currency) })),
        // Fixed now, so the total stays what the member sees.
        taxes: defaults.taxes,
        taxInclusive: defaults.taxInclusive,
        dueAt: dueOn ? endOfDay(dueOn, defaults.timeZone).toISOString() : null,
        notes: notes || null,
      };
      const priced = documentColumns(InvoiceFormSchema.parse(input), defaults);
      const money = (amount: number) => formatMoney(amount, currency);
      const format = createFormatter(locale, defaults.timeZone);
      return {
        input,
        facts: [
          { label: "client", value: input.client },
          { label: "items", value: input.items.map((item) => `${item.qty} × ${item.name}: ${money(item.price)}`).join("\n") },
          { label: "tax", value: money(priced.tax) },
          { label: "total", value: money(priced.total) },
          ...(dueOn ? [{ label: "dueOn" as const, value: format.calendarDate(dueOn) }] : []),
          ...(input.notes ? [{ label: "notes" as const, value: input.notes }] : []),
        ],
      };
    },
    run: async ({ db, actor }, input) => `/app/invoices/${(await createInvoice(db, actor, { ...input, status: "DRAFT" })).id}`,
  }),
  send_invoice: action({
    description: "Prepares sending an existing invoice by email to the address saved for its client. A draft is issued by this.",
    args: z.object({ number: z.string().trim().min(1).max(200) }).strict(),
    input: z.object({ ...invoiceReference, to: z.string() }),
    propose: async (context, { number }) => {
      const invoice = await findInvoice(context, number);
      if (invoice.status === "VOID") throw new ToolError("A void invoice cannot be sent");
      const to = invoice.client_rel?.email;
      if (!to) throw new ToolError("The client of this invoice has no saved email address. The user can add one on the client's page.");
      if (!isEmailConfigured()) throw new ToolError("Email is not set up on this server");
      await assertMayEmailClients(context.db, context.actor.userId);
      return {
        input: { invoiceId: invoice.id, updatedAt: invoice.updatedAt.toISOString(), to },
        facts: [
          { label: "invoice", value: invoice.number },
          { label: "client", value: invoice.client },
          { label: "email", value: to },
          { label: "total", value: formatMoney(invoice.total, invoice.currency) },
        ],
      };
    },
    run: async (context, { to, ...reference }) => {
      const { id } = await reload(context, reference);
      const result = await sendInvoice(context.db, context.actor, id, to);
      if (!result.ok) throw new DomainError(result.retryable ? "EMAIL_UNAVAILABLE" : "EMAIL_REJECTED", "The email was not accepted", 502);
      return `/app/invoices/${id}`;
    },
  }),
  record_payment: action({
    description: "Prepares recording money that was received outside InvoSmart for an issued invoice. Without an amount: the whole balance.",
    args: z.object({ number: z.string().trim().min(1).max(200), amount: z.number().finite().positive().optional(), receivedOn: day.optional(), method: z.enum(PAYMENT_METHODS).default("bank_transfer") }).strict(),
    input: z.object({ ...invoiceReference, amount: z.number().int().positive(), paidAt: z.string(), method: z.enum(PAYMENT_METHODS) }),
    propose: async (context, { number, amount: requested, receivedOn, method }) => {
      const { defaults, today, locale } = context;
      const invoice = await findInvoice(context, number);
      if (!isOpenStatus(invoice.status)) throw new ToolError(`Invoice ${invoice.number} is ${invoice.status} and takes no payment`);
      const amount = requested === undefined ? balanceDue(invoice) : amountIn(requested, invoice.currency);
      if (amount > balanceDue(invoice)) throw new ToolError(`Only ${formatMoney(balanceDue(invoice), invoice.currency)} is still owed`);
      const date = receivedOn ?? today;
      if (date > today) throw new ToolError("The payment date is in the future");
      const paidAt = date === today ? new Date() : toInstant(date, defaults.timeZone, { hour: 12, minute: 0, second: 0 });
      return {
        input: { invoiceId: invoice.id, updatedAt: invoice.updatedAt.toISOString(), amount, paidAt: paidAt.toISOString(), method },
        facts: [
          { label: "invoice", value: invoice.number },
          { label: "client", value: invoice.client },
          { label: "amount", value: formatMoney(amount, invoice.currency) },
          { label: "date", value: createFormatter(locale, defaults.timeZone).calendarDate(date) },
          { label: "method", value: method },
        ],
      };
    },
    run: async (context, { amount, paidAt, method, ...reference }) => {
      const { id } = await reload(context, reference);
      await recordPayment(context.db, context.actor, id, { amount, paidAt: new Date(paidAt), method });
      return `/app/invoices/${id}`;
    },
  }),
  create_client: action({
    description: "Prepares saving a new client.",
    args: z.object({ name: z.string().trim().min(1).max(200), company: z.string().trim().max(200).optional(), email: z.string().trim().max(320).email().optional(), phone: z.string().trim().max(40).optional() }).strict(),
    input: ClientCreateSchema,
    propose: async ({ db, scope, defaults }, args) => {
      if (args.email && (await db.client.findFirst({ where: { ...scope, email: args.email.toLowerCase() }, select: { id: true } }))) {
        throw new ToolError("A client with this email address already exists");
      }
      return {
        input: { ...args, currency: defaults.currency },
        facts: [
          { label: "client", value: args.name },
          ...(["company", "email", "phone"] as const).flatMap((label) => (args[label] ? [{ label, value: args[label] }] : [])),
        ],
      };
    },
    run: async ({ db, actor }, input) => `/app/clients/${(await createClient(db, actor, input)).id}`,
  }),
};

export type ActionKind = keyof typeof ACTIONS;
