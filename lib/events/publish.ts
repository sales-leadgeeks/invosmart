import type { Prisma } from "@prisma/client";

import type { DbTx } from "@/lib/db";
import { notifyMembers, type NotificationInput } from "@/lib/notifications/service";
import { enqueueWebhooks, type WebhookEventInput } from "@/lib/webhooks/outbox";

/** Something that happened in a workspace that people or other systems may want to know. */
export type WorkspaceEvent = {
  /** The same for the same event, so publishing it twice has no effect. */
  id: string;
  at?: Date;
  webhook?: WebhookEventInput;
  notification?: NotificationInput;
};

/**
 * Writes the notifications and outgoing webhooks of events. Call it in the
 * transaction that makes the change: both exist exactly when the change does.
 */
export const publish = async (tx: DbTx, organizationId: string, events: WorkspaceEvent[]): Promise<void> => {
  await notifyMembers(
    tx,
    organizationId,
    events.flatMap(({ id, notification }) => (notification ? [{ ...notification, key: id }] : [])),
  );
  await enqueueWebhooks(
    tx,
    organizationId,
    events.flatMap(({ id, at, webhook }) => (webhook ? [{ ...webhook, eventId: id, at: at ?? new Date() }] : [])),
  );
};

export type JsonObject = Prisma.InputJsonObject;
