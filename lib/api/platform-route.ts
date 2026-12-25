import { getServerSession } from "next-auth";
import type { NextRequest } from "next/server";

import { errorResponse, toErrorResponse } from "@/lib/api/workspace-route";
import { isPlatformAdmin } from "@/lib/devtools/access";
import { notFoundError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { enforceHttps } from "@/lib/security";
import { authOptions } from "@/server/auth";

type PlatformRouteContext<Params> = { request: NextRequest; params: Params; userId: string };

/**
 * Wrapper for the operator tools: HTTPS, session, rate limit, platform
 * administrator. Workspace roles are deliberately not looked at: these routes
 * act on the whole deployment, so an owner of a workspace is a stranger here.
 */
export const platformAdminRoute =
  <Params extends object = object>(bucket: string, handler: (context: PlatformRouteContext<Params>) => Promise<Response>) =>
  async (request: NextRequest, routeContext: { params: Promise<Params> }): Promise<Response> => {
    const insecure = enforceHttps(request);
    if (insecure) return insecure;
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return errorResponse("Unauthorized", "UNAUTHORIZED", 401);
    const limited = await rateLimit(request, bucket, { userId });
    if (limited) return limited;
    if (!isPlatformAdmin(session)) return errorResponse("Forbidden", "FORBIDDEN", 403);
    try {
      return await handler({ request, params: await routeContext.params, userId });
    } catch (error) {
      const response = toErrorResponse(error);
      if (response) return response;
      throw error;
    }
  };

/** The number in `/things/12`; anything else does not exist. */
export const numericId = (value: string, entity: string): number => {
  if (!/^[1-9]\d{0,8}$/.test(value)) throw notFoundError(entity);
  return Number(value);
};
