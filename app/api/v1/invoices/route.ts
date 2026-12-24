import { NextRequest } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import type { LineInput } from "@/lib/invoices/calculate";
import { createInvoice } from "@/lib/invoices/service";
import { ApiAmountError, fromApiItems, fromApiTaxRate, toApiInvoice } from "@/lib/api-v1/invoices";
import { InvoiceStatusEnum } from "@/lib/schemas";
import { getClientIp } from "@/lib/audit/auditLogger";
import {
  apiError,
  apiSuccess,
  type ApiResponseInit,
} from "@/lib/api-v1/http";
import {
  authorizeApiRequest,
  apiWorkspaceScope,
  resolveApiActorUserId,
} from "@/lib/api-v1/auth";
import { executeIdempotently } from "@/lib/api-v1/idempotency";
import { decodeCursor, encodeCursor, parseLimit } from "@/lib/api-v1/pagination";
import { ApiInvoiceCreateSchema } from "@/lib/api-v1/schemas";
import { rateLimitHeaders } from "@/lib/api-v1/rate-limit";

// Keep below the idempotency claim TTL in lib/api-v1/idempotency.ts.
export const maxDuration = 30;

const listQuerySchema = z.object({
  status: InvoiceStatusEnum.optional(),
  q: z.string().trim().max(200).optional(),
});

const responseInit = (requestId: string, rateLimit: { limit: number; remaining: number; resetAt: number }, status?: number): ApiResponseInit => ({
  requestId,
  status,
  headers: rateLimitHeaders(rateLimit),
});

const bodyFromRequest = async (request: NextRequest): Promise<{ ok: true; body: unknown } | { ok: false }> => {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
};

const requiredIdempotencyKey = (request: NextRequest) => {
  const key = request.headers.get("idempotency-key")?.trim();
  return key && key.length <= 255 ? key : null;
};

export async function GET(request: NextRequest) {
  const auth = await authorizeApiRequest(request, "invoices:read", "invoices:list");
  if (!auth.ok) return auth.response;
  const { context } = auth;
  const init = responseInit(context.requestId, context.rateLimit);

  const searchParams = new URL(request.url).searchParams;
  const limit = parseLimit(searchParams.get("limit"));
  if (limit === null) {
    return apiError("INVALID_REQUEST", "limit must be an integer between 1 and 100", init);
  }

  const query = listQuerySchema.safeParse({
    status: searchParams.get("status")?.toUpperCase() || undefined,
    q: searchParams.get("q") || undefined,
  });
  if (!query.success) {
    return apiError("INVALID_REQUEST", "Invalid invoice list filter", init, query.error.flatten());
  }

  const rawCursor = searchParams.get("cursor");
  const cursor = rawCursor ? decodeCursor(rawCursor) : null;
  if (rawCursor && !cursor) {
    return apiError("INVALID_CURSOR", "cursor is invalid or expired", init);
  }

  const scope = apiWorkspaceScope(context.identity);
  const cursorWhere = cursor
    ? {
        OR: [
          { createdAt: { lt: new Date(cursor.createdAt) } },
          { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
        ],
      }
    : {};

  try {
    const invoices = await db.invoice.findMany({
      where: {
        ...scope,
        ...cursorWhere,
        ...(query.data.status ? { status: query.data.status } : {}),
        ...(query.data.q ? { client: { contains: query.data.q, mode: "insensitive" } } : {}),
      },
      take: limit + 1,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    const hasNext = invoices.length > limit;
    const data = hasNext ? invoices.slice(0, limit) : invoices;
    const last = data[data.length - 1];
    const nextCursor = hasNext && last ? encodeCursor(last) : null;

    return apiSuccess(data.map(toApiInvoice), init, { nextCursor, hasMore: hasNext, limit });
  } catch {
    return apiError("INTERNAL_ERROR", "Unable to list invoices", { ...init, status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorizeApiRequest(request, "invoices:write", "invoices:create");
  if (!auth.ok) return auth.response;
  const { context } = auth;
  const init = responseInit(context.requestId, context.rateLimit, 201);

  const idempotencyKey = requiredIdempotencyKey(request);
  if (!idempotencyKey) {
    return apiError("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key is required for invoice creation", { ...init, status: 400 });
  }

  const raw = await bodyFromRequest(request);
  if (!raw.ok) return apiError("INVALID_JSON", "Request body must be valid JSON", { ...init, status: 400 });
  const parsed = ApiInvoiceCreateSchema.safeParse(raw.body);
  if (!parsed.success) {
    return apiError("INVALID_REQUEST", "Invalid invoice payload", { ...init, status: 400 }, parsed.error.flatten());
  }

  const { items: apiItems, taxRate, status, currency, dueAt, ...rest } = parsed.data;
  if (status !== "DRAFT" && status !== "SENT") {
    return apiError("INVALID_REQUEST", "Invalid initial invoice status", { ...init, status: 400 });
  }
  let items: LineInput[];
  try {
    items = fromApiItems(apiItems, currency);
  } catch (error) {
    if (error instanceof ApiAmountError) return apiError("INVALID_REQUEST", error.message, { ...init, status: 400 });
    throw error;
  }

  const actorUserId = await resolveApiActorUserId(context.identity);
  if (!actorUserId) {
    return apiError("INTERNAL_ERROR", "Unable to resolve the API key owner", { ...init, status: 500 });
  }

  try {
    const result = await executeIdempotently({
      workspaceId: context.identity.workspaceId,
      namespace: "POST:/api/v1/invoices",
      key: idempotencyKey,
      body: parsed.data,
      operation: async () => {
        const invoice = await createInvoice(
          db,
          {
            organizationId: context.identity.workspaceId,
            userId: actorUserId,
            ipAddress: getClientIp(request),
            source: "api-v1",
          },
          {
            ...rest,
            items,
            currency,
            status,
            dueAt: dueAt ?? null,
            ...(taxRate === undefined ? {} : { taxes: fromApiTaxRate(taxRate), taxInclusive: false }),
          },
        );
        return { status: 201, data: toApiInvoice(invoice) };
      },
    });

    if (result.kind === "conflict") {
      return apiError("IDEMPOTENCY_CONFLICT", "Idempotency-Key was already used with a different payload", { ...init, status: 409 });
    }
    if (result.kind === "in_progress") {
      return apiError("IDEMPOTENCY_IN_PROGRESS", "A request with this Idempotency-Key is still in progress", { ...init, status: 409, headers: { ...init.headers, "retry-after": "1" } });
    }
    if (result.kind === "unavailable") {
      return apiError("SERVICE_UNAVAILABLE", "Idempotency store is temporarily unavailable; retry with the same Idempotency-Key", { ...init, status: 503, headers: { ...init.headers, "retry-after": "5" } });
    }

    return apiSuccess(result.result!.data, init);
  } catch (error) {
    if (error instanceof DomainError) {
      return apiError(error.status === 404 ? "NOT_FOUND" : "INVALID_REQUEST", error.message, { ...init, status: error.status });
    }
    return apiError("INTERNAL_ERROR", "Unable to create invoice", { ...init, status: 500 });
  }
}
