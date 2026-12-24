import { z } from "zod";

import { fromDateColumn, parseCalendarDate, toCalendarDate } from "@/lib/dates";
import { fromBigInt } from "@/lib/db";
import { categoryName } from "@/lib/expenses/categories";
import { listExpenses, parseExpenseListQuery } from "@/lib/expenses/list";
import { createTranslator } from "@/lib/i18n/core";
import { readLineItems } from "@/lib/invoices/documents";
import { balanceDue, OPEN_STATUSES } from "@/lib/invoices/ledger";
import { invoiceListWhere, parseInvoiceListQuery } from "@/lib/invoices/list";
import { outstandingByCurrency, paidRevenueByClient } from "@/lib/invoices/revenue";
import { formatMoney, sortCurrencyTotals } from "@/lib/money";
import { QUOTE_STATES, quoteState, quoteStateWhere } from "@/lib/quotes/service";
import { AGING_BUCKETS, agingReport } from "@/lib/reports/aging";
import { cashFlowReport } from "@/lib/reports/cash-flow";
import { profitReport } from "@/lib/reports/profit";
import { getReportCurrencies } from "@/lib/reports/request";
import { revenueReport } from "@/lib/reports/revenue";
import { invoiceStatusValues } from "@/lib/schemas";

import { ToolError, type AssistantContext } from "./context";

/** Rows per answer: enough to talk about, and it keeps the request to the model small. */
const MAX_ROWS = 15;

export const day = z.string().refine((value) => parseCalendarDate(value) !== null, "Use YYYY-MM-DD");
const search = z.string().trim().min(1).max(200);

type Tool<Args extends z.ZodType> = { description: string; args: Args; run: (context: AssistantContext, args: z.output<Args>) => Promise<unknown> };
const tool = <Args extends z.ZodType>(definition: Tool<Args>) => definition;

type InvoiceSummary = { number: string; client: string; status: string; issuedAt: Date; dueAt: Date | null; total: number; paid: number; credited: number; currency: string };

/** Amounts go out formatted, so the model neither misreads minor units nor does arithmetic on them. */
const describeInvoice = (invoice: InvoiceSummary & { status: Parameters<typeof balanceDue>[0]["status"] }, { defaults: { timeZone } }: AssistantContext) => ({
  number: invoice.number,
  client: invoice.client,
  status: invoice.status,
  issuedOn: toCalendarDate(invoice.issuedAt, timeZone),
  dueOn: invoice.dueAt && toCalendarDate(invoice.dueAt, timeZone),
  total: formatMoney(invoice.total, invoice.currency),
  balanceDue: formatMoney(balanceDue(invoice), invoice.currency),
});

const totalsOf = (totals: Array<{ currency: string; amount: number }>) => totals.map(({ currency, amount }) => formatMoney(amount, currency));

const reportScopes = async ({ db, actor, defaults }: AssistantContext) =>
  (await getReportCurrencies(db, actor.organizationId, defaults.currency)).map((currency) => ({ organizationId: actor.organizationId, currency, timeZone: defaults.timeZone }));

/**
 * What the assistant can look up. Every tool only reads, and only inside
 * `context.scope`. The descriptions are part of the prompt.
 */
export const TOOLS = {
  search_invoices: tool({
    description: "Invoices, newest first, with the number of matches and totals per currency over all of them. OPEN means issued and not fully paid.",
    args: z
      .object({
        status: z.enum([...invoiceStatusValues, "OPEN"]).optional(),
        client: search.optional(),
        issuedFrom: day.optional(),
        issuedTo: day.optional(),
      })
      .strict(),
    run: async (context, { status, client, issuedFrom, issuedTo }) => {
      const { db, scope, defaults } = context;
      const where = {
        AND: [
          invoiceListWhere(scope, { ...parseInvoiceListQuery({}), from: issuedFrom ?? null, to: issuedTo ?? null }, defaults.timeZone),
          status === "OPEN" ? { status: { in: [...OPEN_STATUSES] } } : status ? { status } : {},
          client ? { client: { contains: client, mode: "insensitive" as const } } : {},
        ],
      };
      const [invoices, groups, open] = await Promise.all([
        db.invoice.findMany({ where, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: MAX_ROWS }),
        db.invoice.groupBy({ by: ["currency"], where, _sum: { total: true }, _count: { _all: true } }),
        outstandingByCurrency(db, where),
      ]);
      return {
        matches: groups.reduce((sum, { _count }) => sum + _count._all, 0),
        totals: totalsOf(sortCurrencyTotals(groups.map(({ currency, _sum }) => ({ currency, amount: fromBigInt(_sum.total ?? 0) })))),
        balanceDue: totalsOf(open),
        invoices: invoices.map((invoice) => describeInvoice(invoice, context)),
      };
    },
  }),
  get_invoice: tool({
    description: "One invoice by its exact number, with items, taxes and payments.",
    args: z.object({ number: search }).strict(),
    run: async (context, { number }) => {
      const invoice = await findInvoice(context, number);
      const { currency } = invoice;
      const payments = await context.db.payment.findMany({ where: { invoiceId: invoice.id }, orderBy: { paidAt: "asc" } });
      return {
        ...describeInvoice(invoice, context),
        items: readLineItems(invoice.items).map(({ name, qty, price }) => ({ name, qty, price: formatMoney(price, currency) })),
        subtotal: formatMoney(invoice.subtotal, currency),
        discount: formatMoney(invoice.discount, currency),
        tax: formatMoney(invoice.tax, currency),
        paid: formatMoney(invoice.paid, currency),
        payments: payments.map((payment) => ({
          on: toCalendarDate(payment.paidAt, context.defaults.timeZone),
          amount: formatMoney(payment.paidAmount, payment.paidCurrency),
          refunded: payment.refundedAmount > 0 ? formatMoney(payment.refundedAmount, payment.paidCurrency) : undefined,
          method: payment.method,
        })),
        notes: invoice.notes,
      };
    },
  }),
  search_clients: tool({
    description: "Clients by name, company or email, with what they paid and still owe. Without a search: the newest clients.",
    args: z.object({ search: search.optional() }).strict(),
    run: async ({ db, scope }, { search: text }) => {
      const matches = text ? { OR: (["name", "company", "email"] as const).map((field) => ({ [field]: { contains: text, mode: "insensitive" as const } })) } : {};
      const where = { AND: [scope, matches] };
      const [count, clients] = await Promise.all([db.client.count({ where }), db.client.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: MAX_ROWS })]);
      const received = await paidRevenueByClient(db, scope, clients.map(({ id }) => id));
      return {
        matches: count,
        clients: await Promise.all(
          clients.map(async ({ id, name, company, email, phone, currency }) => ({
            name,
            company,
            email,
            phone,
            currency,
            received: totalsOf(received.get(id) ?? []),
            owes: totalsOf(await outstandingByCurrency(db, { ...scope, clientId: id })),
          })),
        ),
      };
    },
  }),
  get_receivables: tool({
    description: "What clients owe today, by days past due and by client, for each currency.",
    args: z.object({}).strict(),
    run: async (context) =>
      Promise.all(
        (await reportScopes(context)).map(async (scope) => {
          const { totals, clients, invoices } = await agingReport(context.db, scope, context.today);
          const amounts = (row: typeof totals) =>
            Object.fromEntries([...AGING_BUCKETS, "total" as const].flatMap((bucket) => (row[bucket] > 0 ? [[bucket, formatMoney(row[bucket], scope.currency)]] : [])));
          return {
            currency: scope.currency,
            openInvoices: invoices,
            ...amounts(totals),
            clients: clients.slice(0, MAX_ROWS).map((row) => ({ client: row.client, openInvoices: row.invoices, ...amounts(row) })),
          };
        }),
      ),
  }),
  get_financial_summary: tool({
    description: "Money received, expenses and profit in a period (tax included), the best clients, and the largest expense categories, for each currency.",
    args: z.object({ from: day, to: day }).strict(),
    run: async (context, range) => {
      if (range.from > range.to) throw new ToolError("`from` is after `to`");
      if (range.from < `${Number(range.to.slice(0, 4)) - 5}`) throw new ToolError("Ask for five years at most");
      const t = createTranslator(context.locale);
      return Promise.all(
        (await reportScopes(context)).map(async (scope) => {
          const money = (amount: number) => formatMoney(amount, scope.currency);
          const { totals, categories } = await profitReport(context.db, scope, range, { basis: "received", includeTax: true });
          const { clients } = await revenueReport(context.db, scope, range);
          return {
            currency: scope.currency,
            received: money(totals.income),
            expenses: money(totals.expenses),
            profit: money(totals.profit),
            bestClients: clients.filter(({ received }) => received > 0).slice(0, 5).map(({ client, received }) => ({ client, received: money(received) })),
            expenseCategories: categories.slice(0, 5).map(({ category, amount }) => ({ category: categoryName(category, t), amount: money(amount) })),
          };
        }),
      );
    },
  }),
  get_expected_payments: tool({
    description: "Money expected in the next 12 weeks by due date, including invoices that active schedules will create, for each currency.",
    args: z.object({}).strict(),
    run: async (context) =>
      Promise.all(
        (await reportScopes(context)).map(async (scope) => {
          const { overdue, weeks } = await cashFlowReport(context.db, scope, context.today);
          return {
            currency: scope.currency,
            alreadyOverdue: formatMoney(overdue.amount, scope.currency),
            weeks: weeks.filter(({ amount }) => amount > 0).map(({ from, to, amount }) => ({ from, to, expected: formatMoney(amount, scope.currency) })),
          };
        }),
      ),
  }),
  search_expenses: tool({
    description: "Expenses by period and text (vendor, note or client), newest first, with totals per currency over all matches.",
    args: z.object({ search: search.optional(), from: day.optional(), to: day.optional() }).strict(),
    run: async ({ db, actor, locale }, { search: text, from, to }) => {
      const t = createTranslator(locale);
      const query = { ...parseExpenseListQuery({}), q: text ?? "", from: from ?? null, to: to ?? null };
      const { expenses, totals, pagination } = await listExpenses(db, actor.organizationId, query);
      return {
        matches: pagination.total,
        totals: totalsOf(totals),
        expenses: expenses.slice(0, MAX_ROWS).map((expense) => ({
          on: fromDateColumn(expense.spentOn),
          vendor: expense.vendor,
          category: categoryName(expense.category, t),
          amount: formatMoney(expense.amount, expense.currency),
          client: expense.client?.name,
        })),
      };
    },
  }),
  search_quotes: tool({
    description: "Quotes by state and client, newest first. EXPIRED is a sent quote past its last day.",
    args: z.object({ state: z.enum(QUOTE_STATES).optional(), client: search.optional() }).strict(),
    run: async ({ db, scope, today }, { state, client }) => {
      const where = { AND: [{ organizationId: scope.organizationId }, state ? quoteStateWhere(state, today) : {}, client ? { client: { contains: client, mode: "insensitive" as const } } : {}] };
      const [count, quotes] = await Promise.all([db.quote.count({ where }), db.quote.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: MAX_ROWS })]);
      return {
        matches: count,
        quotes: quotes.map((quote) => ({
          number: quote.number,
          client: quote.client,
          state: quoteState(quote, today),
          total: formatMoney(quote.total, quote.currency),
          quotedOn: quote.issuedOn,
          validUntil: quote.validUntil,
        })),
      };
    },
  }),
};

/** By number, because that is what people and the model see; ids never leave the server. */
export const findInvoice = async ({ db, scope }: AssistantContext, number: string) => {
  const invoice = await db.invoice.findFirst({ where: { ...scope, number: { equals: number.trim(), mode: "insensitive" } }, include: { client_rel: { select: { email: true } } } });
  if (!invoice) throw new ToolError(`There is no invoice ${number}`);
  return invoice;
};

