import { getServerSession } from "next-auth";
import type { NextRequest } from "next/server";

import { errorResponse, toErrorResponse } from "@/lib/api/workspace-route";
import { getClientIp } from "@/lib/audit/auditLogger";
import type { AccountActor, AccountRequest } from "@/lib/auth/account";
import { localeOf } from "@/lib/i18n/negotiate";
import { rateLimit } from "@/lib/rate-limit";
import { enforceHttps } from "@/lib/security";
import { authOptions } from "@/server/auth";

const describeRequest = (request: NextRequest): AccountRequest => ({ ipAddress: getClientIp(request), locale: localeOf(request) });

const respond = async (work: () => Promise<Response>): Promise<Response> => {
  try {
    return await work();
  } catch (error) {
    const response = toErrorResponse(error);
    if (response) return response;
    throw error;
  }
};

type PublicContext = { request: NextRequest; caller: AccountRequest };

/** Wrapper for account routes that work without a session: HTTPS and a rate limit per address. */
export const publicRoute =
  (bucket: string, handler: (context: PublicContext) => Promise<Response>) =>
  async (request: NextRequest): Promise<Response> => {
    const refused = enforceHttps(request) ?? (await rateLimit(request, bucket));
    return refused ?? respond(() => handler({ request, caller: describeRequest(request) }));
  };

type AccountContext = { request: NextRequest; actor: AccountActor };

/** Wrapper for routes about the signed-in person, whatever workspace is active: HTTPS, session, rate limit per user. */
export const accountRoute =
  (bucket: string, handler: (context: AccountContext) => Promise<Response>) =>
  async (request: NextRequest): Promise<Response> => {
    const insecure = enforceHttps(request);
    if (insecure) return insecure;
    const userId = (await getServerSession(authOptions))?.user?.id;
    if (!userId) return errorResponse("Unauthorized", "UNAUTHORIZED", 401);
    const limited = await rateLimit(request, bucket, { userId });
    return limited ?? respond(() => handler({ request, actor: { userId, ...describeRequest(request) } }));
  };
