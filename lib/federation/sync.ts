import { randomUUID } from "node:crypto";

import { agentDb } from "@/lib/ai/agent-db";
import { dispatchEvent } from "@/lib/ai/orchestrator";
import { trustReportSchema } from "@/lib/ai/protocol";
import { getTrustReport } from "@/lib/ai/trustScore";
import { DomainError } from "@/lib/errors";

import { createEvent, readFederationConfig, receiveEvent, sendToPeers, type FederationConfig, type PeerStatus, type Receipt } from "./bus";
import type { FederationEvent } from "./protocol";

/** A peer that has been silent for this long no longer counts. */
const REPORT_DAYS = 30;

export type PeerReport = { tenantId: string; own: boolean; trustScore: number; recommendations: number; reportedAt: Date };

/** The latest report of every deployment, this one included, highest score first. */
export const listReports = async (tenantId: string, now = new Date()): Promise<PeerReport[]> => {
  const [own, received] = await Promise.all([
    getTrustReport(now),
    agentDb.federationInboundEvent.findMany({
      where: { accepted: true, type: "telemetry_sync", eventTimestamp: { gte: new Date(now.getTime() - REPORT_DAYS * 86_400_000) } },
      orderBy: [{ tenantId: "asc" }, { eventTimestamp: "desc" }],
      distinct: ["tenantId"],
      select: { tenantId: true, eventTimestamp: true, payload: true },
    }),
  ]);
  const peers = received.flatMap((row): PeerReport[] => {
    const report = trustReportSchema.safeParse(row.payload).data;
    return report ? [{ tenantId: row.tenantId, own: false, trustScore: report.trustScore, recommendations: report.recommendations, reportedAt: row.eventTimestamp }] : [];
  });
  const self = own ? [{ tenantId, own: true, trustScore: own.trustScore, recommendations: own.recommendations, reportedAt: now }] : [];
  return [...self, ...peers].sort((left, right) => right.trustScore - left.trustScore);
};

export const summariseTrust = (scores: number[]) => {
  const sorted = [...scores].sort((left, right) => left - right);
  const average = sorted.reduce((sum, score) => sum + score, 0) / sorted.length;
  const middle = sorted.length / 2;
  return {
    average,
    median: (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2,
    deviation: Math.sqrt(sorted.reduce((sum, score) => sum + (score - average) ** 2, 0) / sorted.length),
  };
};

const healthOf = (average: number) => (average >= 80 ? "healthy" : average >= 60 ? "degraded" : "critical");

/** One row per change of the network, for the history chart. */
const recordNetwork = async (tenantId: string): Promise<void> => {
  const reports = await listReports(tenantId);
  if (reports.length === 0) return;
  const { average, median, deviation } = summariseTrust(reports.map(({ trustScore }) => trustScore));
  const [highest, lowest] = [reports[0], reports.at(-1)!];
  await agentDb.federationMetrics.create({
    data: {
      cycleId: randomUUID(),
      tenantId,
      participants: reports.length,
      averageTrust: average,
      medianTrust: median,
      trustStdDeviation: deviation,
      highestTenant: highest.tenantId,
      highestTrust: highest.trustScore,
      lowestTenant: lowest.tenantId,
      lowestTrust: lowest.trustScore,
      aggregatedPriorities: [],
      networkHealth: healthOf(average),
    },
  });
};

export const requireFederationConfig = (): FederationConfig => {
  const config = readFederationConfig();
  if (!config) throw new DomainError("FEDERATION_NOT_CONFIGURED", "Federation is not configured", 503);
  return config;
};

/** Sends this deployment's own report to every peer. */
export const shareReport = async (): Promise<PeerStatus[]> => {
  const config = requireFederationConfig();
  const report = await getTrustReport();
  if (!report) throw new DomainError("NO_TRUST_DATA", "There is no trust score to share yet", 409);
  const event = createEvent(config, report);
  const deliveries = await sendToPeers(config, event);
  for (const { endpoint, reachable } of deliveries) {
    await dispatchEvent({ type: "federation_sync", source: "federation", traceId: event.id, payload: { direction: "sent", peer: endpoint, delivered: reachable } });
  }
  await recordNetwork(config.tenantId);
  return deliveries;
};

/** Stores a peer's report and updates the history. A repeated delivery changes nothing. */
export const acceptReport = async (event: FederationEvent): Promise<Receipt> => {
  const config = requireFederationConfig();
  const receipt = await receiveEvent(config, event);
  if (receipt === "accepted") {
    await dispatchEvent({ type: "federation_sync", source: "federation", traceId: event.id, payload: { direction: "received", peer: event.tenantId, delivered: true } });
    await recordNetwork(config.tenantId);
  }
  return receipt;
};

export const listNetworkHistory = async (limit = 60) => {
  const rows = await agentDb.federationMetrics.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { createdAt: true, participants: true, averageTrust: true, networkHealth: true },
  });
  return rows.reverse();
};
