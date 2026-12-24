import { z } from "zod";

import { endOfDay, parseCalendarDate, toCalendarDate, toInstant } from "@/lib/dates";
import type { DbTx } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import type { SearchParams } from "@/lib/lists";
import { firstParam } from "@/lib/lists";

export type StatementEntry = {
  date: Date;
  kind: "invoice" | "payment" | "creditNote";
  /** Number of the invoice or credit note. */
  reference: string;
  /** Raises (invoice) or lowers (payment, credit note) what the client owes. */
  amount: number;
  /** What the client owes after this entry. */
  balance: number;
};

export type Statement = { currency: string; from: string; to: string; opening: number; entries: StatementEntry[]; closing: number };

export type StatementQuery = { currency: string; from: string; to: string };

const calendarDate = z.string().refine((value) => parseCalendarDate(value) !== null);
const StatementQuerySchema = z.object({ currency: z.string().regex(/^[A-Z]{3}$/), from: calendarDate, to: calendarDate });

/** Defaults to this year so far, in the client's currency. */
export const parseStatementQuery = (params: SearchParams, defaults: { currency: string; timeZone: string }, now = new Date()): StatementQuery => {
  const today = toCalendarDate(now, defaults.timeZone);
  const parsed = StatementQuerySchema.safeParse({
    currency: firstParam(params.currency) || defaults.currency,
    from: firstParam(params.from) || `${today.slice(0, 4)}-01-01`,
    to: firstParam(params.to) || today,
  });
  if (!parsed.success || parsed.data.from > parsed.data.to) throw new DomainError("INVALID_PERIOD", "Choose a valid period");
  return parsed.data;
};

type Owner = { organizationId: string } | { userId: string };

/** Invoices a client is billed for; drafts are unknown to them and void ones are not owed. */
export const billedInvoices = (scope: Owner, clientId: string) => ({ ...scope, clientId, status: { notIn: ["DRAFT" as const, "VOID" as const] } });

type SettledInvoice = { status: string; total: number; paid: number; credited: number; payments: Array<{ paidAmount: number; refundedAmount: number; paidAt: Date }> };

/**
 * What each payment settled. Refunds have no date of their own, so a payment
 * counts with what was kept of it. A refund that left the invoice paid is not
 * owed again (lib/invoices/ledger.ts), so that part still counts.
 */
const keptPayments = ({ status, total, paid, credited, payments }: SettledInvoice) => {
  let waived = status === "PAID" ? Math.max(0, total - paid - credited) : 0;
  return payments
    .map(({ paidAmount, refundedAmount, paidAt }) => {
      const share = Math.min(waived, refundedAmount);
      waived -= share;
      return { paidAt, kept: paidAmount - refundedAmount + share };
    })
    .filter(({ kept }) => kept > 0);
};

/** The client's account in one currency: every invoice, payment and credit note with a running balance. */
export const loadStatement = async (
  db: Pick<DbTx, "invoice">,
  scope: Owner,
  clientId: string,
  { currency, from, to }: StatementQuery,
  timeZone: string,
): Promise<Statement> => {
  const start = toInstant(from, timeZone);
  const end = endOfDay(to, timeZone);
  const invoices = await db.invoice.findMany({
    where: { ...billedInvoices(scope, clientId), currency },
    select: {
      number: true,
      status: true,
      total: true,
      paid: true,
      credited: true,
      issuedAt: true,
      payments: { select: { paidAmount: true, refundedAmount: true, paidAt: true } },
      creditNotes: { select: { number: true, amount: true, issuedAt: true } },
    },
  });
  const order = { invoice: 0, creditNote: 1, payment: 2 } as const;
  const all = invoices
    .flatMap((invoice): Array<Omit<StatementEntry, "balance">> => [
      { date: invoice.issuedAt, kind: "invoice", reference: invoice.number, amount: invoice.total },
      ...invoice.creditNotes.map((note) => ({ date: note.issuedAt, kind: "creditNote" as const, reference: note.number, amount: -note.amount })),
      ...keptPayments(invoice).map((payment) => ({ date: payment.paidAt, kind: "payment" as const, reference: invoice.number, amount: -payment.kept })),
    ])
    .filter(({ date }) => date <= end)
    .sort((left, right) => left.date.getTime() - right.date.getTime() || order[left.kind] - order[right.kind] || left.reference.localeCompare(right.reference));

  const opening = all.filter(({ date }) => date < start).reduce((sum, { amount }) => sum + amount, 0);
  let balance = opening;
  const entries = all.filter(({ date }) => date >= start).map((entry) => ({ ...entry, balance: (balance += entry.amount) }));
  return { currency, from, to, opening, entries, closing: balance };
};
