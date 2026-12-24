-- Additive: every automated action keeps the state it replaced, recommendations
-- remember when they were done and measured, and peer telemetry is stored
-- instead of living in process memory.

-- AlterEnum
ALTER TYPE "AutoActionType" ADD VALUE 'RECOMMENDATION_WITHDRAWN';
ALTER TYPE "AutoActionType" ADD VALUE 'WINNER_SELECTED';

-- AlterTable
ALTER TABLE "OptimizationLog" ADD COLUMN     "appliedAt" TIMESTAMP(3),
ADD COLUMN     "evaluatedAt" TIMESTAMP(3);

-- The last change of a row that is applied today was marking it as applied.
UPDATE "OptimizationLog" SET "appliedAt" = "updatedAt" WHERE "status" = 'APPLIED';

-- AlterTable
ALTER TABLE "FederationInboundEvent" ADD COLUMN     "payload" JSONB;

-- AlterTable
ALTER TABLE "AiAutoAction" ADD COLUMN     "agent" TEXT,
ADD COLUMN     "evidence" JSONB,
ADD COLUMN     "newState" JSONB,
ADD COLUMN     "previousState" JSONB,
ADD COLUMN     "statusChangeReason" TEXT,
ADD COLUMN     "statusChangedAt" TIMESTAMP(3),
ADD COLUMN     "statusChangedBy" TEXT,
ADD COLUMN     "target" TEXT;

-- CreateIndex
CREATE INDEX "OptimizationLog_status_createdAt_idx" ON "OptimizationLog"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AgentEventLog_createdAt_idx" ON "AgentEventLog"("createdAt");

-- CreateIndex
CREATE INDEX "AiAutoAction_target_idx" ON "AiAutoAction"("target");
