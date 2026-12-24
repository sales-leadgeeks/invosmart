-- A deleted account and a closed workspace keep their row, because financial
-- records point to them. See SECURITY.md "Retention and deletion".
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "Organization" ADD COLUMN "closedAt" TIMESTAMP(3);

-- The retention job looks for closed workspaces only.
CREATE INDEX "Organization_closedAt_idx" ON "Organization"("closedAt");
