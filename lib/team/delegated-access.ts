import type { DbTx } from "@/lib/db";
import { turnOffEndpoint } from "@/lib/webhooks/turn-off";

/**
 * Ends what someone set up that keeps acting for them: API keys, invitations
 * that would let them back in, and webhooks to an address of theirs. It ends
 * with their right to manage the workspace. Without `organizationId` it ends
 * everywhere.
 */
export const endDelegatedAccess = async (tx: DbTx, { userId, organizationId }: { userId: string; organizationId?: string }, now = new Date()): Promise<void> => {
  const workspace = organizationId ? { organizationId } : {};
  await tx.apiKey.updateMany({ where: { ...workspace, createdById: userId, revokedAt: null }, data: { revokedAt: now } });
  await tx.workspaceInvitation.updateMany({ where: { ...workspace, invitedById: userId, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });
  const endpoints = await tx.webhookEndpoint.findMany({ where: { ...workspace, createdById: userId, enabled: true }, select: { id: true } });
  for (const { id } of endpoints) await turnOffEndpoint(tx, id, "creator_left");
};
