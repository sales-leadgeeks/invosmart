-- Additive: quotes (lib/quotes) and the version of a client's portal links.
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'DECLINED');

CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT,
    "number" TEXT NOT NULL,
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
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "issuedOn" TEXT NOT NULL,
    "validUntil" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "sentAt" TIMESTAMP(3),
    "sentTo" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedBy" TEXT,
    "declineReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Quote_organizationId_number_key" ON "Quote"("organizationId", "number");
CREATE INDEX "Quote_organizationId_createdAt_idx" ON "Quote"("organizationId", "createdAt");
CREATE INDEX "Quote_organizationId_status_idx" ON "Quote"("organizationId", "status");
CREATE INDEX "Quote_clientId_idx" ON "Quote"("clientId");
ALTER TABLE "Quote"
  ADD CONSTRAINT "Quote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Quote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Quote_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One invoice per quote, whatever is clicked twice.
ALTER TABLE "Invoice" ADD COLUMN "quoteId" TEXT;
CREATE UNIQUE INDEX "Invoice_quoteId_key" ON "Invoice"("quoteId");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_quoteId_fkey"
  FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Client" ADD COLUMN "portalVersion" INTEGER NOT NULL DEFAULT 1;
