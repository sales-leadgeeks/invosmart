import type { NextRequest } from "next/server";

import { getClientIp } from "@/lib/audit/auditLogger";
import { notFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { enforceHttps } from "@/lib/security";

import { errorResponse, toErrorResponse } from "./workspace-route";

type ShareRouteContext<Params> = { request: NextRequest; params: Params; ipAddress: string | null };

/**
 * Wrapper for public routes opened with a signed link. The session is never
 * read: the handler verifies the token before it touches the database, and
 * answers 404 for a bad token and a missing row alike.
 */
export const shareRoute =
  <Params extends object = object>(
    { bucket, maxRequests }: { bucket: string; maxRequests?: number },
    handler: (context: ShareRouteContext<Params>) => Promise<Response>,
  ) =>
  async (request: NextRequest, routeContext: { params: Promise<Params> }): Promise<Response> => {
    const insecure = enforceHttps(request);
    if (insecure) return insecure;
    const limited = await rateLimit(request, bucket, maxRequests ? { maxRequests } : {});
    if (limited) return limited;
    try {
      const params = ((await (routeContext as typeof routeContext | undefined)?.params) ?? {}) as Params;
      return await handler({ request, params, ipAddress: getClientIp(request) ?? null });
    } catch (error) {
      const response = toErrorResponse(error);
      if (response) return response;
      logger.error("Shared link request failed", { bucket, error });
      return errorResponse("Something went wrong", "INTERNAL_ERROR", 500);
    }
  };

/** Throws the 404 of the route when the check of its token failed. */
export function assertLink(valid: boolean, entity: string): asserts valid {
  if (!valid) throw notFoundError(entity);
}
