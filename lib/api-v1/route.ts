import type { NextRequest } from "next/server";
import { ZodError, type z } from "zod";

import type { ApiKeyScope } from "@/lib/api-scopes";
import { getClientIp } from "@/lib/audit/auditLogger";
import { DomainError } from "@/lib/errors";
import type { InvoiceActor } from "@/lib/invoices/service";
import { logger } from "@/lib/logger";

import { authorizeApiRequest, hasApiScope, resolveApiActorUserId } from "./auth";
import { apiError, apiNoContent, apiSuccess, type ApiErrorCode, type ApiResponseInit } from "./http";
import { executeIdempotently } from "./idempotency";
import { ApiAmountError } from "./invoices";
import { decodeCursor, encodeCursor, parseLimit } from "./pagination";
import { rateLimitHeaders } from "./rate-limit";

/** `null` answers 204. */
type ApiResult = { data: unknown; meta?: Record<string, unknown>; status?: number } | null;

type ApiRouteContext<Params> = {
  request: NextRequest;
  params: Params;
  query: URLSearchParams;
  organizationId: string;
  /** Acts for the member who created the key. */
  actor: InvoiceActor & { organizationId: string };
};

type ApiRouteOptions = { scopes: [ApiKeyScope, ...ApiKeyScope[]]; bucket: string };

/** A failure of the API itself, with a code of its own. */
class ApiFailure extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly status: number,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** A business conflict has been INVALID_REQUEST with status 409 since the first release. */
const codeOf = ({ code, status }: DomainError): ApiErrorCode => {
  if (code === "INVALID_JSON" || code === "INVALID_CURSOR") return code;
  if (status === 404) return "NOT_FOUND";
  return status === 503 ? "SERVICE_UNAVAILABLE" : "INVALID_REQUEST";
};

const toFailure = (error: unknown, init: ApiResponseInit): Response => {
  if (error instanceof ApiFailure) {
    const headers = { ...init.headers, ...(error.retryAfter ? { "retry-after": String(error.retryAfter) } : {}) };
    return apiError(error.code, error.message, { ...init, status: error.status, headers });
  }
  if (error instanceof DomainError) {
    // The stable reason behind the general code, such as QUOTE_NOT_ACCEPTED.
    return apiError(codeOf(error), error.message, { ...init, status: error.status }, { reason: error.code, ...(error.field ? { field: error.field } : {}) });
  }
  if (error instanceof ApiAmountError) return apiError("INVALID_REQUEST", error.message, { ...init, status: 400 });
  if (error instanceof ZodError) return apiError("INVALID_REQUEST", "Invalid request", { ...init, status: 400 }, error.flatten());
  logger.error("API v1 request failed", { error });
  return apiError("INTERNAL_ERROR", "The request could not be completed", { ...init, status: 500 });
};

/**
 * Wrapper for `/api/v1` routes: HTTPS, rate limit per key, key and scopes, then
 * the handler, whose queries are limited to `organizationId`. Expected
 * failures become the documented error shape.
 */
export const apiRoute =
  <Params extends object = object>({ scopes, bucket }: ApiRouteOptions, handler: (context: ApiRouteContext<Params>) => Promise<ApiResult>) =>
  async (request: NextRequest, routeContext: { params: Promise<Params> }): Promise<Response> => {
    const auth = await authorizeApiRequest(request, scopes[0], bucket);
    if (!auth.ok) return auth.response;
    const { identity, requestId, rateLimit } = auth.context;
    const init: ApiResponseInit = { requestId, headers: rateLimitHeaders(rateLimit) };
    if (!scopes.every((scope) => hasApiScope(identity, scope))) {
      return apiError("FORBIDDEN", "API key scope does not allow this operation", { ...init, status: 403 }, { required: scopes });
    }
    try {
      const userId = await resolveApiActorUserId(identity);
      if (!userId) throw new Error("The API key has no owner");
      const organizationId = identity.workspaceId;
      const result = await handler({
        request,
        params: ((await (routeContext as typeof routeContext | undefined)?.params) ?? {}) as Params,
        query: new URL(request.url).searchParams,
        organizationId,
        actor: { organizationId, userId, ipAddress: getClientIp(request), source: "api-v1" },
      });
      if (result === null) return apiNoContent({ ...init, status: 204 });
      return apiSuccess(result.data, { ...init, status: result.status }, result.meta);
    } catch (error) {
      return toFailure(error, init);
    }
  };

export const readApiJson = async <Schema extends z.ZodType>(request: Request, schema: Schema): Promise<z.output<Schema>> => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new DomainError("INVALID_JSON", "Request body must be valid JSON");
  }
  return schema.parse(body);
};

const IDEMPOTENCY_FAILURES = {
  conflict: () => new ApiFailure("IDEMPOTENCY_CONFLICT", "Idempotency-Key was already used with a different payload", 409),
  in_progress: () => new ApiFailure("IDEMPOTENCY_IN_PROGRESS", "A request with this Idempotency-Key is still in progress", 409, 1),
  unavailable: () => new ApiFailure("SERVICE_UNAVAILABLE", "Idempotency store is temporarily unavailable; retry with the same Idempotency-Key", 503, 5),
};

/** A create: needs an `Idempotency-Key`, and repeating it returns the first answer. */
export const apiCreateRoute = <Schema extends z.ZodType, Params extends object = object>(
  { schema, ...options }: ApiRouteOptions & { schema: Schema },
  create: (context: ApiRouteContext<Params>, input: z.output<Schema>) => Promise<unknown>,
) =>
  apiRoute<Params>(options, async (context) => {
    const { request, params, organizationId } = context;
    const key = request.headers.get("idempotency-key")?.trim();
    if (!key || key.length > 255) throw new ApiFailure("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key is required", 400);
    const input = await readApiJson(request, schema);
    const outcome = await executeIdempotently({
      workspaceId: organizationId,
      namespace: options.bucket,
      key,
      body: { params, input },
      operation: async () => ({ status: 201, data: await create(context, input) }),
    });
    if (outcome.kind === "conflict" || outcome.kind === "in_progress" || outcome.kind === "unavailable") throw IDEMPOTENCY_FAILURES[outcome.kind]();
    return { data: outcome.result!.data, status: 201 };
  });

type PageArgs = { where: object; take: number; orderBy: Array<Record<string, "desc">> };

/** One page, newest first. `load` combines `where` with the workspace filter. */
export const cursorPage = async <Row extends { id: string; createdAt: Date }>(query: URLSearchParams, load: (args: PageArgs) => Promise<Row[]>) => {
  const limit = parseLimit(query.get("limit"));
  if (limit === null) throw new DomainError("INVALID_LIMIT", "limit must be an integer between 1 and 100");
  const raw = query.get("cursor");
  const cursor = raw ? decodeCursor(raw) : null;
  if (raw && !cursor) throw new DomainError("INVALID_CURSOR", "cursor is invalid or expired");
  const createdAt = cursor ? new Date(cursor.createdAt) : undefined;
  const rows = await load({
    where: cursor ? { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: cursor.id } }] } : {},
    take: limit + 1,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const page = rows.slice(0, limit);
  const hasMore = rows.length > limit;
  return { rows: page, meta: { nextCursor: hasMore ? encodeCursor(page[page.length - 1]) : null, hasMore, limit } };
};
