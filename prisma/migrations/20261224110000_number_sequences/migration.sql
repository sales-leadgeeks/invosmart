-- Additive: atomic document numbering per workspace (lib/numbering.ts).
-- Numbers used to be "count + 1", which reused the number of a deleted invoice
-- and could collide under concurrency.

ALTER TABLE "Organization" ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'Asia/Jakarta';

CREATE TABLE "NumberSequence" (
    "scope" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NumberSequence_pkey" PRIMARY KEY ("scope", "kind", "period")
);

-- Continue after the highest number each workspace already used in a month.
-- Numbers of invoices deleted before this migration are not recorded anywhere,
-- so only those above the highest remaining one could be handed out again.
INSERT INTO "NumberSequence" ("scope", "kind", "period", "lastValue", "updatedAt")
SELECT
  COALESCE("organizationId", 'user:' || "userId"),
  'INV',
  substring("number" from 5 for 6),
  max(substring("number" from 12)::integer),
  CURRENT_TIMESTAMP
FROM "Invoice"
WHERE "number" ~ '^INV-[0-9]{6}-[0-9]{1,8}$'
GROUP BY 1, 3;

-- Receipt numbers were unique across all workspaces, from one global counter.
ALTER TABLE "Receipt" ADD COLUMN "organizationId" TEXT;

UPDATE "Receipt" r
SET "organizationId" = i."organizationId"
FROM "Payment" p
JOIN "Invoice" i ON i."id" = p."invoiceId"
WHERE p."id" = r."paymentId";

DROP INDEX "Receipt_receiptNo_key";
CREATE UNIQUE INDEX "receipt_organization_number" ON "Receipt"("organizationId", "receiptNo");

INSERT INTO "NumberSequence" ("scope", "kind", "period", "lastValue", "updatedAt")
SELECT
  "organizationId",
  'RCP',
  substring("receiptNo" from 5 for 6),
  max(substring("receiptNo" from 12)::integer),
  CURRENT_TIMESTAMP
FROM "Receipt"
WHERE "organizationId" IS NOT NULL AND "receiptNo" ~ '^RCP-[0-9]{6}-[0-9]{1,8}$'
GROUP BY 1, 3;
