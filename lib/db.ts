import { PrismaClient, type Prisma } from "@prisma/client";

/**
 * Money columns are BIGINT minor units (lib/money.ts, ADR 017). Prisma reads
 * them as bigint, which JSON cannot carry and arithmetic cannot mix with
 * numbers, so the client exposes them as numbers. A value beyond 2^53 - 1
 * would silently lose precision; reading one fails instead.
 */
export const fromBigInt = (value: bigint | number): number => {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Money amount exceeds the safe integer range");
  return amount;
};

const nullableFromBigInt = (value: bigint | null): number | null => (value === null ? null : fromBigInt(value));

export const createDb = () =>
  new PrismaClient().$extends({
    name: "money",
    result: {
      invoice: {
        subtotal: { needs: { subtotal: true }, compute: (row) => fromBigInt(row.subtotal) },
        tax: { needs: { tax: true }, compute: (row) => fromBigInt(row.tax) },
        total: { needs: { total: true }, compute: (row) => fromBigInt(row.total) },
        discount: { needs: { discount: true }, compute: (row) => fromBigInt(row.discount) },
        discountValue: { needs: { discountValue: true }, compute: (row) => nullableFromBigInt(row.discountValue) },
        paid: { needs: { paid: true }, compute: (row) => fromBigInt(row.paid) },
        credited: { needs: { credited: true }, compute: (row) => fromBigInt(row.credited) },
      },
      creditNote: {
        amount: { needs: { amount: true }, compute: (row) => fromBigInt(row.amount) },
        tax: { needs: { tax: true }, compute: (row) => fromBigInt(row.tax) },
      },
      invoiceTemplate: {
        subtotal: { needs: { subtotal: true }, compute: (row) => fromBigInt(row.subtotal) },
        tax: { needs: { tax: true }, compute: (row) => fromBigInt(row.tax) },
        total: { needs: { total: true }, compute: (row) => fromBigInt(row.total) },
        discount: { needs: { discount: true }, compute: (row) => fromBigInt(row.discount) },
        discountValue: { needs: { discountValue: true }, compute: (row) => nullableFromBigInt(row.discountValue) },
      },
      recurringInvoice: {
        subtotal: { needs: { subtotal: true }, compute: (row) => fromBigInt(row.subtotal) },
        tax: { needs: { tax: true }, compute: (row) => fromBigInt(row.tax) },
        total: { needs: { total: true }, compute: (row) => fromBigInt(row.total) },
        discount: { needs: { discount: true }, compute: (row) => fromBigInt(row.discount) },
        discountValue: { needs: { discountValue: true }, compute: (row) => nullableFromBigInt(row.discountValue) },
      },
      payment: {
        paidAmount: { needs: { paidAmount: true }, compute: (row) => fromBigInt(row.paidAmount) },
        refundedAmount: { needs: { refundedAmount: true }, compute: (row) => fromBigInt(row.refundedAmount) },
      },
      paymentAttempt: {
        amount: { needs: { amount: true }, compute: (row) => fromBigInt(row.amount) },
      },
      paymentEvent: {
        amount: { needs: { amount: true }, compute: (row) => nullableFromBigInt(row.amount) },
      },
    },
  });

export type Db = ReturnType<typeof createDb>;

/** What a query helper needs: the client itself or an interactive transaction. */
export type DbTx = Omit<Db, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;

type Row<Delegate> = Prisma.Result<Delegate, Record<string, never>, "findUniqueOrThrow">;
export type InvoiceRow = Row<Db["invoice"]>;
export type InvoiceTemplateRow = Row<Db["invoiceTemplate"]>;
export type RecurringInvoiceRow = Row<Db["recurringInvoice"]>;
export type PaymentRow = Row<Db["payment"]>;
export type CreditNoteRow = Row<Db["creditNote"]>;
export type PaymentAttemptRow = Row<Db["paymentAttempt"]>;

declare global {
  var __db: Db | undefined;
}

const _db = globalThis.__db ?? createDb();

if (process.env.NODE_ENV !== "production") {
  globalThis.__db = _db;
}

export const db = _db;
