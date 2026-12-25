import type { DbTx } from "@/lib/db";
import { publish } from "@/lib/events/publish";

/** Shown on the settings page as `webhooks.disabled.<reason>`. */
export type TurnOffReason = "gone" | "failing" | "creator_left";

/** Turns an endpoint off with everything still waiting for it, and tells the people who can turn it on again. */
export const turnOffEndpoint = async (tx: DbTx, id: string, reason: TurnOffReason): Promise<boolean> => {
  const [endpoint] = await tx.webhookEndpoint.updateManyAndReturn({ where: { id, enabled: true }, data: { enabled: false, disabledReason: reason } });
  if (!endpoint) return false;
  await tx.webhookDelivery.updateMany({ where: { endpointId: id, status: "PENDING" }, data: { status: "FAILED", nextAttemptAt: null, lastError: "The webhook was turned off" } });
  await publish(tx, endpoint.organizationId, [
    {
      id: `webhook_${id}_${endpoint.updatedAt.getTime()}`,
      notification: { type: "webhookDisabled", href: "/app/settings/webhooks", data: { name: new URL(endpoint.url).host }, managersOnly: true },
    },
  ]);
  return true;
};
