import type { Prisma } from "@prisma/client";

import type { DbTx } from "@/lib/db";

import type { TEST_EVENT, WebhookEventType } from "./events";

export type WebhookEventInput = { type: WebhookEventType; data: Prisma.InputJsonObject };

/** The body as it is sent: what happened, when, and to what. */
export const webhookPayload = (type: WebhookEventType | typeof TEST_EVENT, at: Date, data: Prisma.InputJsonObject): Prisma.InputJsonObject => ({
  type,
  timestamp: at.toISOString(),
  data,
});

/** Queues events for every enabled endpoint that subscribed to them. */
export const enqueueWebhooks = async (
  tx: Pick<DbTx, "webhookEndpoint" | "webhookDelivery">,
  organizationId: string,
  events: Array<WebhookEventInput & { eventId: string; at: Date }>,
): Promise<void> => {
  if (events.length === 0) return;
  const endpoints = await tx.webhookEndpoint.findMany({ where: { organizationId, enabled: true }, select: { id: true, events: true } });
  const data = endpoints.flatMap(({ id: endpointId, events: subscribed }) =>
    events
      .filter(({ type }) => Array.isArray(subscribed) && subscribed.includes(type))
      .map(({ type, eventId, at, data: body }) => ({ endpointId, eventId, eventType: type, payload: webhookPayload(type, at, body) })),
  );
  if (data.length > 0) await tx.webhookDelivery.createMany({ data, skipDuplicates: true });
};
