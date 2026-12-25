import { z } from "zod";

import { trustReportSchema } from "@/lib/ai/protocol";

/**
 * Federation Data Protocol, version 2 (docs/ai/federation.md): one deployment
 * tells another how well its own agents are doing. A message holds those five
 * numbers and the deployment's name; nothing about customers or other peers.
 */
export const federationEventSchema = z.object({
  id: z.string().min(1).max(100),
  type: z.literal("telemetry_sync"),
  tenantId: z.string().min(1).max(100),
  timestamp: z.iso.datetime(),
  signatureAlgorithm: z.enum(["hmac-sha256", "rsa-sha256"]),
  signature: z.string().regex(/^[0-9a-f]+$/i),
  payload: trustReportSchema.strict(),
});

export type FederationEvent = z.output<typeof federationEventSchema>;
