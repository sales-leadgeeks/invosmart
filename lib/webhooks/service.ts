import { randomUUID } from "node:crypto";

import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import type { DbTx } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import type { InvoiceActor } from "@/lib/invoices/service";
import { parsePublicUrl, UnsafeUrlError } from "@/lib/net/safe-request";
import { encryptWorkspaceSecret, getActiveKey } from "@/lib/team/secrets";

import { TEST_EVENT, WEBHOOK_EVENTS } from "./events";
import { webhookPayload } from "./outbox";
import { createWebhookSecret } from "./signature";

const MAX_ENDPOINTS = 10;
/** Both secrets sign for this long after a rotation. */
export const ROTATION_HOURS = 24;

/** Signing secrets are stored encrypted; without the key the feature is off. */
export const isWebhookStorageConfigured = (): boolean => {
  try {
    getActiveKey();
    return true;
  } catch {
    return false;
  }
};

const publicUrl = z
  .string()
  .trim()
  .max(2_000)
  .superRefine((value, context) => {
    try {
      parsePublicUrl(value);
    } catch (error) {
      context.addIssue({ code: "custom", message: error instanceof UnsafeUrlError ? error.message : "The URL is not valid" });
    }
  });

export const WebhookEndpointSchema = z
  .object({
    url: publicUrl,
    description: z.string().trim().max(200).nullish(),
    events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length).transform((events) => [...new Set(events)]),
    enabled: z.boolean().default(true),
  })
  .strict();

export type WebhookEndpointInput = z.output<typeof WebhookEndpointSchema>;

/** Everything but the secrets. */
const publicFields = {
  id: true,
  url: true,
  description: true,
  events: true,
  enabled: true,
  disabledReason: true,
  lastSuccessAt: true,
  previousSecretExpiresAt: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.WebhookEndpointSelect;

type Actor = InvoiceActor & { organizationId: string };
type WebhookDb = Pick<DbTx, "webhookEndpoint" | "webhookDelivery">;

const audit = (action: string, actor: Actor, endpoint: { id: string; url: string }) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action,
    entity: "WebhookEndpoint",
    entityId: endpoint.id,
    // The query of a webhook URL can hold a credential.
    details: { host: new URL(endpoint.url).host },
    ipAddress: actor.ipAddress,
  });

const newSecret = () => {
  if (!isWebhookStorageConfigured()) throw new DomainError("ENCRYPTION_NOT_CONFIGURED", "Encryption for workspace secrets is not configured", 503);
  const secret = createWebhookSecret();
  return { secret, secretCiphertext: encryptWorkspaceSecret(secret) };
};

export const listEndpoints = (db: WebhookDb, organizationId: string) =>
  db.webhookEndpoint.findMany({ where: { organizationId }, orderBy: { createdAt: "asc" }, select: publicFields });

export type WebhookEndpointView = Awaited<ReturnType<typeof listEndpoints>>[number];

export const findEndpoint = async (db: WebhookDb, organizationId: string, id: string): Promise<WebhookEndpointView> => {
  const endpoint = await db.webhookEndpoint.findFirst({ where: { id, organizationId }, select: publicFields });
  if (!endpoint) throw notFoundError("Webhook");
  return endpoint;
};

/** The secret is returned here and by `rotateSecret` only. */
export const createEndpoint = async (db: WebhookDb, actor: Actor, input: WebhookEndpointInput) => {
  const { organizationId } = actor;
  if ((await db.webhookEndpoint.count({ where: { organizationId } })) >= MAX_ENDPOINTS) {
    throw new DomainError("TOO_MANY_WEBHOOKS", `A workspace can have ${MAX_ENDPOINTS} webhooks`, 409);
  }
  const { secret, secretCiphertext } = newSecret();
  const endpoint = await db.webhookEndpoint.create({ data: { ...input, organizationId, secretCiphertext }, select: publicFields });
  audit("WEBHOOK_CREATE", actor, endpoint);
  return { endpoint, secret };
};

export const updateEndpoint = async (db: WebhookDb, actor: Actor, id: string, input: WebhookEndpointInput) => {
  await findEndpoint(db, actor.organizationId, id);
  const endpoint = await db.webhookEndpoint.update({
    where: { id },
    data: { ...input, ...(input.enabled ? { disabledReason: null } : {}) },
    select: publicFields,
  });
  audit("WEBHOOK_UPDATE", actor, endpoint);
  return endpoint;
};

export const deleteEndpoint = async (db: WebhookDb, actor: Actor, id: string): Promise<void> => {
  const endpoint = await findEndpoint(db, actor.organizationId, id);
  await db.webhookEndpoint.delete({ where: { id } });
  audit("WEBHOOK_DELETE", actor, endpoint);
};

/** The old secret keeps signing for a day, so the receiver can switch without missing events. */
export const rotateSecret = async (db: WebhookDb, actor: Actor, id: string, now = new Date()) => {
  await findEndpoint(db, actor.organizationId, id);
  const { secretCiphertext: previousSecretCiphertext } = await db.webhookEndpoint.findUniqueOrThrow({ where: { id }, select: { secretCiphertext: true } });
  const { secret, secretCiphertext } = newSecret();
  const endpoint = await db.webhookEndpoint.update({
    where: { id },
    data: { secretCiphertext, previousSecretCiphertext, previousSecretExpiresAt: new Date(now.getTime() + ROTATION_HOURS * 3_600_000) },
    select: publicFields,
  });
  audit("WEBHOOK_ROTATE_SECRET", actor, endpoint);
  return { endpoint, secret };
};

const deliveryFields = {
  id: true,
  eventId: true,
  eventType: true,
  status: true,
  attempts: true,
  nextAttemptAt: true,
  lastStatus: true,
  lastError: true,
  deliveredAt: true,
  createdAt: true,
} as const satisfies Prisma.WebhookDeliverySelect;

export const listDeliveries = async (db: WebhookDb, organizationId: string, endpointId: string, take = 50) => {
  await findEndpoint(db, organizationId, endpointId);
  return db.webhookDelivery.findMany({ where: { endpointId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: deliveryFields });
};

export type WebhookDeliveryView = Awaited<ReturnType<typeof listDeliveries>>[number];

/** Queued like any other event, so it proves the whole path. */
export const queueTestEvent = async (db: WebhookDb, actor: Actor, endpointId: string, now = new Date()) => {
  const endpoint = await findEndpoint(db, actor.organizationId, endpointId);
  if (!endpoint.enabled) throw new DomainError("WEBHOOK_DISABLED", "Turn the webhook on first", 409);
  return db.webhookDelivery.create({
    data: { endpointId, eventId: `evt_test_${randomUUID()}`, eventType: TEST_EVENT, payload: webhookPayload(TEST_EVENT, now, { message: "This is a test event from InvoSmart." }) },
    select: deliveryFields,
  });
};

/** Sends a finished delivery again, with the same id: the receiver can tell it is the same event. */
export const redeliver = async (db: WebhookDb, actor: Actor, endpointId: string, deliveryId: string, now = new Date()): Promise<void> => {
  const endpoint = await findEndpoint(db, actor.organizationId, endpointId);
  if (!endpoint.enabled) throw new DomainError("WEBHOOK_DISABLED", "Turn the webhook on first", 409);
  const { count } = await db.webhookDelivery.updateMany({
    where: { id: deliveryId, endpointId, status: { in: ["FAILED", "SUCCEEDED"] } },
    data: { status: "PENDING", attempts: 0, nextAttemptAt: now, lastStatus: null, lastError: null },
  });
  if (count === 0 && !(await db.webhookDelivery.findFirst({ where: { id: deliveryId, endpointId }, select: { id: true } }))) throw notFoundError("Delivery");
};
