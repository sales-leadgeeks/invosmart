-- Brings a migrated database level with schema.prisma. These objects were only
-- ever created by `prisma db push`, so a chain-built database lacked them.
-- Every statement is guarded: on a database that already has them it is a
-- no-op.

ALTER TABLE "FeatureFlag" ADD COLUMN IF NOT EXISTS "targetUsers" JSONB;

-- schema.prisma declares @updatedAt (set by the client), not a default.
ALTER TABLE "Payment" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- Client emails are unique per workspace ("client_organization_email"). The
-- older per-user index also rejected the same client email in two workspaces
-- of one user.
DROP INDEX IF EXISTS "client_user_email";

-- A database that lived without these foreign keys can hold references to rows
-- that no longer exist. Invoice.clientId is ON DELETE SET NULL, so clearing a
-- dangling value is what the constraint would have done.
UPDATE "Invoice" i
SET "clientId" = NULL
WHERE i."clientId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Client" c WHERE c."id" = i."clientId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Invoice_clientId_fkey' AND conrelid = '"Invoice"'::regclass
  ) THEN
    ALTER TABLE "Invoice"
      ADD CONSTRAINT "Invoice_clientId_fkey"
      FOREIGN KEY ("clientId") REFERENCES "Client"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Client_userId_fkey' AND conrelid = '"Client"'::regclass
  ) THEN
    ALTER TABLE "Client"
      ADD CONSTRAINT "Client_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;
