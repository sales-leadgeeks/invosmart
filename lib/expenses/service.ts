import { z } from "zod";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import { fromDateColumn, parseCalendarDate, toCalendarDate, toDateColumn } from "@/lib/dates";
import type { DbTx, ExpenseRow } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { assertClientInScope } from "@/lib/invoices/documents";
import type { InvoiceActor } from "@/lib/invoices/service";
import { MAX_MONEY } from "@/lib/money";
import { CurrencySchema } from "@/lib/schemas";
import { getDocumentDefaults } from "@/lib/tax";
import { requireOrganization } from "@/lib/workspace-settings";

export const EXPENSE_SOURCES = ["manual", "scan"] as const;

const expenseFields = z
  .object({
    spentOn: z.string().refine((value) => parseCalendarDate(value) !== null, "Date must be YYYY-MM-DD"),
    vendor: z.string().trim().min(1).max(200),
    categoryId: z.string().min(1),
    clientId: z.string().min(1).nullable().default(null),
    currency: CurrencySchema.unwrap(),
    amount: z.number().int().positive().max(MAX_MONEY),
    tax: z.number().int().nonnegative().default(0),
    note: z
      .string()
      .trim()
      .max(1_000)
      .nullable()
      .default(null)
      .transform((value) => value || null),
  })
  .strict();

const taxFitsAmount = ({ tax, amount }: { tax: number; amount: number }) => tax <= amount;
const TAX_ERROR = { message: "The tax cannot be more than the amount", path: ["tax"] };

export const ExpenseCreateSchema = expenseFields.extend({ source: z.enum(EXPENSE_SOURCES).default("manual") }).refine(taxFitsAmount, TAX_ERROR);
export const ExpenseUpdateSchema = expenseFields.refine(taxFitsAmount, TAX_ERROR);

export type ExpenseInput = z.output<typeof ExpenseUpdateSchema>;

type ExpenseDb = Pick<DbTx, "expense" | "expenseCategory" | "client" | "organization">;

const auditDetails = (expense: ExpenseRow) => ({
  spentOn: fromDateColumn(expense.spentOn),
  vendor: expense.vendor,
  categoryId: expense.categoryId,
  clientId: expense.clientId,
  currency: expense.currency,
  amount: expense.amount,
  tax: expense.tax,
});

const audit = (actor: InvoiceActor, action: string, expense: ExpenseRow, extra: Record<string, unknown> = {}) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action,
    entity: "Expense",
    entityId: expense.id,
    details: { ...auditDetails(expense), ...extra },
    ipAddress: actor.ipAddress,
  });

/** `previousCategoryId`: an expense keeps a category that was archived later. */
const assertValid = async (db: ExpenseDb, organizationId: string, input: ExpenseInput, now: Date, previousCategoryId?: string) => {
  const category = await db.expenseCategory.findFirst({
    where: { id: input.categoryId, organizationId, ...(input.categoryId === previousCategoryId ? {} : { archivedAt: null }) },
    select: { id: true },
  });
  if (!category) throw notFoundError("Category");
  await assertClientInScope(db, { organizationId }, input.clientId);
  const { timeZone } = await getDocumentDefaults(db, organizationId);
  if (input.spentOn > toCalendarDate(now, timeZone)) throw new DomainError("EXPENSE_IN_FUTURE", "The expense date is in the future", 400, "spentOn");
};

export const createExpense = async (
  db: ExpenseDb,
  actor: InvoiceActor,
  { source, ...input }: z.output<typeof ExpenseCreateSchema>,
  now = new Date(),
): Promise<ExpenseRow> => {
  const organizationId = requireOrganization(actor);
  await assertValid(db, organizationId, input, now);
  const expense = await db.expense.create({
    data: { ...input, spentOn: toDateColumn(input.spentOn), source, organizationId, createdById: actor.userId },
  });
  audit(actor, "EXPENSE_CREATE", expense, { source });
  return expense;
};

const findExpense = async (db: ExpenseDb, organizationId: string, id: string): Promise<ExpenseRow> => {
  const expense = await db.expense.findFirst({ where: { id, organizationId } });
  if (!expense) throw notFoundError("Expense");
  return expense;
};

export const updateExpense = async (db: ExpenseDb, actor: InvoiceActor, id: string, input: ExpenseInput, now = new Date()): Promise<ExpenseRow> => {
  const organizationId = requireOrganization(actor);
  const previous = await findExpense(db, organizationId, id);
  await assertValid(db, organizationId, input, now, previous.categoryId);
  const expense = await db.expense.update({ where: { id }, data: { ...input, spentOn: toDateColumn(input.spentOn) } });
  audit(actor, "EXPENSE_UPDATE", expense, { previous: auditDetails(previous) });
  return expense;
};

export const deleteExpense = async (db: ExpenseDb, actor: InvoiceActor, id: string): Promise<void> => {
  const expense = await findExpense(db, requireOrganization(actor), id);
  await db.expense.delete({ where: { id } });
  audit(actor, "EXPENSE_DELETE", expense);
};
