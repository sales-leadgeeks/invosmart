-- Additive: schedules that create invoices (lib/recurring).
CREATE TYPE "RecurringStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ENDED');

CREATE TABLE "RecurringInvoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT,
    "client" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "subtotalMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL,
    "totalMinor" BIGINT NOT NULL,
    "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
    "taxes" JSONB NOT NULL DEFAULT '[]',
    "discountType" TEXT,
    "discountValue" BIGINT,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "notes" TEXT,
    "unit" TEXT NOT NULL,
    "interval" INTEGER NOT NULL,
    "startOn" TEXT NOT NULL,
    "endOn" TEXT,
    "dueInDays" INTEGER,
    "autoSend" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecurringStatus" NOT NULL DEFAULT 'ACTIVE',
    "position" INTEGER NOT NULL DEFAULT 0,
    "nextOn" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RecurringInvoice_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RecurringInvoice_status_nextOn_idx" ON "RecurringInvoice"("status", "nextOn");
CREATE INDEX "RecurringInvoice_organizationId_createdAt_idx" ON "RecurringInvoice"("organizationId", "createdAt");
ALTER TABLE "RecurringInvoice"
  ADD CONSTRAINT "RecurringInvoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "RecurringInvoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "RecurringInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Invoice"
  ADD COLUMN "recurringId" TEXT,
  ADD COLUMN "recurringOn" TEXT,
  ADD COLUMN "sendPending" BOOLEAN NOT NULL DEFAULT false;
-- One invoice per occurrence, whatever runs twice.
CREATE UNIQUE INDEX "invoice_recurring_occurrence" ON "Invoice"("recurringId", "recurringOn");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_recurringId_fkey"
  FOREIGN KEY ("recurringId") REFERENCES "RecurringInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
