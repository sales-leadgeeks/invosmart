-- Who set up a webhook, so it can end with their right to manage the workspace.
ALTER TABLE "WebhookEndpoint" ADD COLUMN "createdById" TEXT;

-- Removing or demoting a member used to change the membership only. End what
-- people who no longer manage the workspace left behind.
UPDATE "ApiKey" k
SET "revokedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
WHERE k."revokedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "Membership" m
    WHERE m."organizationId" = k."organizationId" AND m."userId" = k."createdById" AND m."role" IN ('OWNER', 'ADMIN')
  );

UPDATE "WorkspaceInvitation" i
SET "revokedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
WHERE i."acceptedAt" IS NULL
  AND i."revokedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "Membership" m
    WHERE m."organizationId" = i."organizationId" AND m."userId" = i."invitedById" AND m."role" IN ('OWNER', 'ADMIN')
  );
