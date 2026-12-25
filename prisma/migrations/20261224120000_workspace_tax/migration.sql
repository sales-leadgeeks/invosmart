-- Additive: tax as a workspace setting, tax lines and discounts on documents,
-- and the business identity and language printed on them.

ALTER TABLE "Organization"
  ADD COLUMN "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "documentLocale" TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN "address" TEXT,
  ADD COLUMN "taxId" TEXT,
  ADD COLUMN "email" TEXT,
  ADD COLUMN "phone" TEXT;

ALTER TABLE "Client" ADD COLUMN "documentLocale" TEXT;

CREATE TABLE "TaxRate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TaxRate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TaxRate_organizationId_archivedAt_idx" ON "TaxRate"("organizationId", "archivedAt");
ALTER TABLE "TaxRate" ADD CONSTRAINT "TaxRate_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing workspaces keep the 10% they have been charging by default until an
-- owner or admin changes it. New workspaces get their default from the app.
INSERT INTO "TaxRate" ("id", "organizationId", "name", "rateBps", "isDefault", "updatedAt")
SELECT 'tax_' || md5("id"), "id", 'Tax', 1000, true, CURRENT_TIMESTAMP FROM "Organization";

ALTER TABLE "Invoice"
  ADD COLUMN "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "taxes" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "discountType" TEXT,
  ADD COLUMN "discountValue" BIGINT,
  ADD COLUMN "discountMinor" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "InvoiceTemplate"
  ADD COLUMN "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "taxes" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "discountType" TEXT,
  ADD COLUMN "discountValue" BIGINT,
  ADD COLUMN "discountMinor" BIGINT NOT NULL DEFAULT 0;

-- Describe the tax already charged; no amount changes.
UPDATE "Invoice" SET "taxes" = jsonb_build_array(jsonb_build_object(
  'name', 'Tax',
  'rateBps', round("taxMinor"::numeric * 10000 / "subtotalMinor")::integer,
  'base', "subtotalMinor",
  'amount', "taxMinor"
))
WHERE "taxMinor" > 0 AND "subtotalMinor" > 0;

UPDATE "InvoiceTemplate" SET "taxes" = jsonb_build_array(jsonb_build_object(
  'name', 'Tax',
  'rateBps', round("taxMinor"::numeric * 10000 / "subtotalMinor")::integer,
  'base', "subtotalMinor",
  'amount', "taxMinor"
))
WHERE "taxMinor" > 0 AND "subtotalMinor" > 0;
