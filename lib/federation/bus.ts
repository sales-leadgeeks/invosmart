import { createHash, createHmac, createPrivateKey, createPublicKey, randomUUID, sign, timingSafeEqual, verify } from "node:crypto";

import { Prisma } from "@prisma/client";

import { agentDb } from "@/lib/ai/agent-db";
import { isAgentEnabled } from "@/lib/ai/flags";
import type { TrustReport } from "@/lib/ai/trustScore";
import { DomainError } from "@/lib/errors";

import type { FederationEvent } from "./protocol";

const PEER_TIMEOUT_MS = 5_000;
/** Events older or newer than this are refused, so a captured one is useless soon. */
export const MAX_CLOCK_SKEW_MS = 5 * 60_000;

export type FederationConfig = {
  tenantId: string;
  endpoints: string[];
  /** Lets peers in. It never signs: every peer holds it, so it proves nothing about the sender. */
  token: string;
  hmacSecret: string | null;
  privateKey: string | null;
  publicKey: string | null;
};

const setting = (value: string | undefined) => value?.trim() || null;

export type FederationState = "disabled" | "not_configured" | "ready";

/** Read on every call, so there is nothing to keep in memory. Null until the switch, the token and a signing key are set. */
export const readFederationConfig = (): FederationConfig | null => {
  const token = setting(process.env.FEDERATION_TOKEN_SECRET);
  const hmacSecret = setting(process.env.FEDERATION_HMAC_SECRET);
  const privateKey = setting(process.env.FEDERATION_PRIVATE_KEY);
  if (!isAgentEnabled("federation") || !token || !(hmacSecret || privateKey)) return null;
  return {
    tenantId: setting(process.env.FEDERATION_TENANT_ID) ?? "local",
    endpoints: (process.env.FEDERATION_ENDPOINTS ?? "").split(",").map((entry) => entry.trim().replace(/\/+$/, "")).filter(Boolean),
    token,
    hmacSecret,
    privateKey,
    publicKey: setting(process.env.FEDERATION_PUBLIC_KEY),
  };
};

export const federationState = (): FederationState => {
  if (!isAgentEnabled("federation")) return "disabled";
  return readFederationConfig() ? "ready" : "not_configured";
};

type Unsigned = Pick<FederationEvent, "type" | "tenantId" | "timestamp" | "payload">;

/** The id is not signed: replays are recognised by their signature. */
const signedContent = ({ type, tenantId, timestamp, payload }: Unsigned) =>
  Buffer.from(
    JSON.stringify([type, tenantId, timestamp, payload.trustScore, payload.successRate, payload.withdrawnRate, payload.blockedRate, payload.recommendations]),
  );

const hmac = (secret: string, content: Buffer) => createHmac("sha256", secret).update(content).digest();

export const createEvent = (config: FederationConfig, payload: TrustReport, now = new Date()): FederationEvent => {
  const unsigned: Unsigned = { type: "telemetry_sync", tenantId: config.tenantId, timestamp: now.toISOString(), payload };
  const content = signedContent(unsigned);
  const signature = config.privateKey ? sign("sha256", content, createPrivateKey(config.privateKey)) : hmac(config.hmacSecret!, content);
  return {
    ...unsigned,
    id: randomUUID(),
    signatureAlgorithm: config.privateKey ? "rsa-sha256" : "hmac-sha256",
    signature: signature.toString("hex"),
  };
};

const isAuthentic = ({ publicKey, hmacSecret }: FederationConfig, event: FederationEvent): boolean => {
  const content = signedContent(event);
  const signature = Buffer.from(event.signature, "hex");
  // A peer with a public key must use it; a shared secret would let anyone who holds it speak for that peer.
  if (publicKey) {
    try {
      return event.signatureAlgorithm === "rsa-sha256" && verify("sha256", content, createPublicKey(publicKey), signature);
    } catch {
      return false;
    }
  }
  if (event.signatureAlgorithm !== "hmac-sha256" || !hmacSecret) return false;
  const expected = hmac(hmacSecret, content);
  return expected.length === signature.length && timingSafeEqual(expected, signature);
};

export type Receipt = "accepted" | "duplicate" | "own";

/** Checks an event from a peer and stores it once. Nothing is written for an event that fails a check. */
export const receiveEvent = async (config: FederationConfig, event: FederationEvent, now = new Date()): Promise<Receipt> => {
  if (!isAuthentic(config, event)) throw new DomainError("FEDERATION_SIGNATURE_INVALID", "Invalid federation signature", 401);
  const eventTimestamp = new Date(event.timestamp);
  if (Math.abs(now.getTime() - eventTimestamp.getTime()) > MAX_CLOCK_SKEW_MS) throw new DomainError("FEDERATION_EVENT_STALE", "Stale federation event", 401);
  if (event.tenantId === config.tenantId) return "own";
  try {
    await agentDb.federationInboundEvent.create({
      data: {
        eventId: event.id,
        tenantId: event.tenantId,
        type: event.type,
        signatureAlgorithm: event.signatureAlgorithm,
        // Of the bytes: the same signature can be written in more than one way.
        signatureHash: createHash("sha256").update(Buffer.from(event.signature, "hex")).digest("hex"),
        eventTimestamp,
        payload: event.payload,
        accepted: true,
      },
    });
    return "accepted";
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "duplicate";
    throw error;
  }
};

export type PeerStatus = { endpoint: string; reachable: boolean; latencyMs: number | null };

const callPeer = async (config: FederationConfig, endpoint: string, path: string, body?: unknown): Promise<PeerStatus> => {
  const startedAt = Date.now();
  try {
    const response = await fetch(`${endpoint}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${config.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(PEER_TIMEOUT_MS),
    });
    return { endpoint, reachable: response.ok, latencyMs: Date.now() - startedAt };
  } catch {
    return { endpoint, reachable: false, latencyMs: null };
  }
};

export const sendToPeers = (config: FederationConfig, event: FederationEvent): Promise<PeerStatus[]> =>
  Promise.all(config.endpoints.map((endpoint) => callPeer(config, endpoint, "/api/federation/events", event)));

export const checkPeers = (config: FederationConfig): Promise<PeerStatus[]> =>
  Promise.all(config.endpoints.map((endpoint) => callPeer(config, endpoint, "/api/federation/status")));
