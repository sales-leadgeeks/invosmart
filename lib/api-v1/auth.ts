import type { NextRequest } from "next/server";

import { verifyApiKey } from "@/lib/api-keys";
import type { ApiKeyScope } from "@/lib/api-scopes";
import { db } from "@/lib/db";
import { enforceHttps, getClientIp } from "@/lib/security";
import { hasWorkspacePermission } from "@/lib/workspaces";

import {
  apiError,
  getRequestId,
  type ApiErrorCode,
} from "@/lib/api-v1/http";
import {
  consumeApiRateLimit,
  isRateLimited,
  rateLimitHeaders,
  type ApiRateLimitState,
} from "@/lib/api-v1/rate-limit";

/** Who a key acts for: its creator, in its workspace. */
export type ApiKeyIdentity = {
  keyId: string;
  workspaceId: string;
  userId: string;
  scopes: readonly string[];
};

export type ApiRequestContext = {
  requestId: string;
  identity: ApiKeyIdentity;
  rateLimit: ApiRateLimitState;
};

const requestedWorkspaceId = (request: NextRequest) =>
  (request.nextUrl as { searchParams?: URLSearchParams } | undefined)?.searchParams?.get("organizationId") ||
  request.headers.get("x-organization-id") ||
  request.headers.get("x-workspace-id");

const authFailure = (
  requestId: string,
  code: ApiErrorCode,
  message: string,
  status: number,
  headers?: Record<string, string>,
) => apiError(code, message, { requestId, status, headers });

/**
 * Null for a missing or wrong key, and for one whose creator may no longer
 * manage the workspace: a key never outlives that right, however it was lost.
 * A failing database is an error, not a wrong key.
 */
const authenticateApiKey = async (request: NextRequest): Promise<ApiKeyIdentity | null> => {
  const result = await verifyApiKey(request.headers.get("authorization"));
  if (!result.ok) return null;
  const { id, organizationId, userId, scopes } = result.apiKey;
  const creator = await db.membership.findUnique({ where: { organizationId_userId: { organizationId, userId } }, select: { role: true } });
  if (!creator || !hasWorkspacePermission(creator.role, "manage_workspace")) return null;
  return { keyId: id, workspaceId: organizationId, userId, scopes };
};

export const hasApiScope = (
  identity: ApiKeyIdentity,
  requiredScope: ApiKeyScope | string,
) => identity.scopes.includes(requiredScope);

/** Authenticate, enforce transport/workspace constraints, and rate-limit. */
export const authorizeApiRequest = async (
  request: NextRequest,
  requiredScope: ApiKeyScope | string,
  bucket: string,
): Promise<{ ok: true; context: ApiRequestContext } | { ok: false; response: Response }> => {
  const requestId = getRequestId(request);

  if (enforceHttps(request)) {
    return {
      ok: false,
      response: authFailure(requestId, "HTTPS_REQUIRED", "HTTPS is required for this endpoint", 403),
    };
  }

  const identity = await authenticateApiKey(request);
  const rateIdentifier = identity?.keyId || getClientIp(request);
  const rateLimit = await consumeApiRateLimit(rateIdentifier, bucket);
  const rateHeaders = rateLimitHeaders(rateLimit);

  if (isRateLimited(rateLimit)) {
    return {
      ok: false,
      response: authFailure(
        requestId,
        "RATE_LIMITED",
        "Too many requests. Please try again later.",
        429,
        { ...rateHeaders, "retry-after": String(Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000))) },
      ),
    };
  }

  if (!identity) {
    return {
      ok: false,
      response: authFailure(
        requestId,
        "UNAUTHORIZED",
        "A valid API key is required",
        401,
        { ...rateHeaders, "www-authenticate": "Bearer" },
      ),
    };
  }

  const requested = requestedWorkspaceId(request);
  if (requested && requested !== identity.workspaceId) {
    return {
      ok: false,
      response: authFailure(requestId, "FORBIDDEN", "Workspace access denied", 403, rateHeaders),
    };
  }

  if (!hasApiScope(identity, requiredScope)) {
    return {
      ok: false,
      response: authFailure(requestId, "FORBIDDEN", "API key scope does not allow this operation", 403, rateHeaders),
    };
  }

  return { ok: true, context: { requestId, identity, rateLimit } };
};
