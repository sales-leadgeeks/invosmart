import { NextResponse, type NextRequest } from "next/server";

import { errorResponse, toErrorResponse } from "@/lib/api/workspace-route";
import { requireFederationBearer } from "@/lib/federation/auth";
import { federationState } from "@/lib/federation/bus";
import { federationEventSchema } from "@/lib/federation/protocol";
import { acceptReport } from "@/lib/federation/sync";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Reports from peer deployments. The peer bearer (FEDERATION_TOKEN_SECRET) and
 * the signature are checked before anything is written, then the age and
 * whether the event was seen before (lib/federation/bus.ts). It never reads the
 * session or cookies, which is why it is on the CSRF exemption list in
 * lib/security/csrf.ts.
 */
export const maxDuration = 10;

const MAX_BODY_BYTES = 16 * 1024;

/** Counts the bytes as they arrive: Content-Length can be missing or wrong. Null past the limit. */
const readLimited = async (request: NextRequest): Promise<string | null> => {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    received += value.byteLength;
    if (received > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export const POST = async (request: NextRequest): Promise<Response> => {
  if (federationState() !== "ready") return errorResponse("Federation is not configured", "FEDERATION_NOT_CONFIGURED", 503);
  const limited = await rateLimit(request, "federation-events");
  if (limited) return limited;
  const denied = requireFederationBearer(request);
  if (denied) return denied;

  const text = await readLimited(request);
  if (text === null) return errorResponse("Request body too large", "BODY_TOO_LARGE", 413);
  const event = federationEventSchema.safeParse(parseJson(text));
  if (!event.success) return errorResponse("Invalid federation event", "INVALID_REQUEST", 400);

  try {
    const receipt = await acceptReport(event.data);
    return NextResponse.json({ receipt }, { status: receipt === "accepted" ? 202 : 200 });
  } catch (error) {
    const response = toErrorResponse(error);
    if (response) return response;
    logger.error("Inbound federation event failed", { error });
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
};
