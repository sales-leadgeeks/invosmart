-- Repairs the migration chain for an empty database.
--
-- The `Client` table and several `Invoice`, `User` and `Payment` columns were
-- added to schema.prisma without a migration (they reached early databases
-- through `prisma db push`), so `prisma migrate deploy` stopped at
-- 20260811171520_add_m0_phase2_models with `relation "Client" does not exist`.
--
-- 20260813120000_workspace_rbac_foundation has a second ordering fault: it
-- inserts memberships with ON CONFLICT ("organizationId", "userId") before it
-- creates that unique index. Creating the two tables and the index here lets
-- it run unchanged (it uses CREATE ... IF NOT EXISTS). Neither historical file
-- is edited, so checksums recorded in _prisma_migrations stay valid.
--
-- This migration sorts right after the baseline, so a fresh database gets
-- those objects before anything refers to them. A database that already ran
-- the later migrations sees it as pending and applies it once; every
-- statement is guarded, so there it only fills in what is missing. How to
-- reconcile an existing database: docs/DATABASE.md, "Reconciling an existing
-- database".

CREATE TABLE IF NOT EXISTS "Client" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "company" TEXT,
    "taxId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Client_userId_idx" ON "Client"("userId");

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "defaultCurrency" TEXT NOT NULL DEFAULT 'IDR';

ALTER TABLE "Invoice"
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'IDR',
  ADD COLUMN IF NOT EXISTS "emailedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "emailLog" JSONB,
  ADD COLUMN IF NOT EXISTS "clientId" TEXT;

ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "gatewayProvider" TEXT,
  ADD COLUMN IF NOT EXISTS "gatewayPaymentId" TEXT,
  ADD COLUMN IF NOT EXISTS "gatewayStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "gatewayMetadata" JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'WorkspaceRole' AND n.nspname = current_schema()
  ) THEN
    CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "primaryColor" TEXT,
    "fontFamily" TEXT,
    "defaultCurrency" TEXT NOT NULL DEFAULT 'IDR',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Membership" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Membership_organizationId_userId_key"
  ON "Membership"("organizationId", "userId");
