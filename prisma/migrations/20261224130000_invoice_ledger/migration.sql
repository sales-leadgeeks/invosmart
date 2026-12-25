-- Additive: payments, credit notes, voiding and a timeline (lib/invoices/ledger.ts).
-- The previous release does not know VOID: once an invoice has been voided,
-- roll forward instead of back.

ALTER TYPE "InvoiceStatus" ADD VALUE 'VOID';

ALTER TABLE "Invoice"
  ADD COLUMN "paidMinor" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "creditedMinor" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "voidedAt" TIMESTAMP(3),
  ADD COLUMN "voidReason" TEXT;

CREATE INDEX "Invoice_organizationId_issuedAt_idx" ON "Invoice"("organizationId", "issuedAt");
CREATE INDEX "Invoice_organizationId_dueAt_idx" ON "Invoice"("organizationId", "dueAt");

CREATE TABLE "CreditNote" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "invoiceId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL,
    "taxes" JSONB NOT NULL DEFAULT '[]',
    "reason" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "credit_note_organization_number" ON "CreditNote"("organizationId", "number");
CREATE INDEX "CreditNote_invoiceId_idx" ON "CreditNote"("invoiceId");
CREATE INDEX "CreditNote_organizationId_issuedAt_idx" ON "CreditNote"("organizationId", "issuedAt");
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "InvoiceEvent" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "actorId" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvoiceEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InvoiceEvent_invoiceId_createdAt_idx" ON "InvoiceEvent"("invoiceId", "createdAt");
ALTER TABLE "InvoiceEvent" ADD CONSTRAINT "InvoiceEvent_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- "Mark as paid" used to change the status only. Record those payments, so
-- every paid invoice is backed by Payment rows.
INSERT INTO "Payment" ("id", "invoiceId", "paidAmountMinor", "paidCurrency", "paidAt", "method", "createdAt", "updatedAt")
SELECT
  'manual_' || md5(i."id"),
  i."id",
  i."totalMinor",
  i."currency",
  COALESCE(i."paidAt", i."updatedAt"),
  'other',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Invoice" i
WHERE i."status" = 'PAID'
  AND i."totalMinor" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "Payment" p
    WHERE p."invoiceId" = i."id" AND p."refundedAmountMinor" < p."paidAmountMinor"
  );

UPDATE "Invoice" i
SET "paidMinor" = totals."net"
FROM (
  SELECT "invoiceId", sum("paidAmountMinor" - "refundedAmountMinor") AS "net"
  FROM "Payment"
  GROUP BY "invoiceId"
) totals
WHERE totals."invoiceId" = i."id";
