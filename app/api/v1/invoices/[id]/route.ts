import { NextRequest } from "next/server";

import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { readLineItems } from "@/lib/invoices/documents";
import { deleteInvoice, updateInvoice } from "@/lib/invoices/service";
import { getClientIp } from "@/lib/audit/auditLogger";
import { ApiAmountError, fromApiItems, fromApiTaxRate, redenominateItems, toApiInvoice } from "@/lib/api-v1/invoices";
import { apiError, apiNoContent, apiSuccess, type ApiResponseInit } from "@/lib/api-v1/http";
import { authorizeApiRequest, apiWorkspaceScope, resolveApiActorUserId } from "@/lib/api-v1/auth";
import { ApiInvoicePatchSchema } from "@/lib/api-v1/schemas";
import { rateLimitHeaders } from "@/lib/api-v1/rate-limit";

type RouteContext = { params: Promise<{ id: string }> };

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

const domainFailure = (error: unknown, init: ApiResponseInit) => {
  if (error instanceof ApiAmountError) return apiError("INVALID_REQUEST", error.message, { ...init, status: 400 });
  if (error instanceof DomainError) {
    return apiError(error.status === 404 ? "NOT_FOUND" : "INVALID_REQUEST", error.message, { ...init, status: error.status });
  }
  return null;
};

const getId = async (context: RouteContext) => (await context.params).id;

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await authorizeApiRequest(request, "invoices:read", "invoices:detail");
  if (!auth.ok) return auth.response;
  const { context: apiContext } = auth;
  const init = responseInit(apiContext.requestId, apiContext.rateLimit);
  const id = await getId(context);
  if (!id) return apiError("INVALID_REQUEST", "Invoice id is required", init);

  try {
    const invoice = await db.invoice.findFirst({
      where: { id, ...apiWorkspaceScope(apiContext.identity) },
    });
    if (!invoice) return apiError("NOT_FOUND", "Invoice not found", { ...init, status: 404 });
    return apiSuccess(toApiInvoice(invoice), init);
  } catch {
    return apiError("INTERNAL_ERROR", "Unable to read invoice", { ...init, status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await authorizeApiRequest(request, "invoices:write", "invoices:update");
  if (!auth.ok) return auth.response;
  const { context: apiContext } = auth;
  const init = responseInit(apiContext.requestId, apiContext.rateLimit);
  const id = await getId(context);
  if (!id) return apiError("INVALID_REQUEST", "Invoice id is required", init);

  const raw = await bodyFromRequest(request);
  if (!raw.ok) return apiError("INVALID_JSON", "Request body must be valid JSON", { ...init, status: 400 });
  const parsed = ApiInvoicePatchSchema.safeParse(raw.body);
  if (!parsed.success) return apiError("INVALID_REQUEST", "Invalid invoice payload", { ...init, status: 400 }, parsed.error.flatten());

  const scope = apiWorkspaceScope(apiContext.identity);
  try {
    const existing = await db.invoice.findFirst({ where: { id, ...scope } });
    if (!existing) return apiError("NOT_FOUND", "Invoice not found", { ...init, status: 404 });

    const { items, taxRate, currency = existing.currency, issuedAt, ...rest } = parsed.data;
    const nextItems = items
      ? fromApiItems(items, currency)
      : currency === existing.currency
        ? undefined
        : redenominateItems(readLineItems(existing.items), existing.currency, currency);
    const updated = await updateInvoice(
      db,
      {
        organizationId: apiContext.identity.workspaceId,
        userId: (await resolveApiActorUserId(apiContext.identity)) ?? existing.userId,
        ipAddress: getClientIp(request),
        source: "api-v1",
      },
      id,
      {
        ...rest,
        // v1 has always allowed this; the reason makes the change visible.
        revisionReason: "Changed through the API",
        ...(nextItems ? { items: nextItems, currency } : {}),
        ...(taxRate === undefined ? {} : { taxes: fromApiTaxRate(taxRate), taxInclusive: false }),
        ...(issuedAt === undefined ? {} : { issuedAt: new Date(issuedAt) }),
      },
    );

    return apiSuccess(toApiInvoice(updated), init);
  } catch (error) {
    return domainFailure(error, init) ?? apiError("INTERNAL_ERROR", "Unable to update invoice", { ...init, status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await authorizeApiRequest(request, "invoices:write", "invoices:delete");
  if (!auth.ok) return auth.response;
  const { context: apiContext } = auth;
  const init = responseInit(apiContext.requestId, apiContext.rateLimit);
  const id = await getId(context);
  if (!id) return apiError("INVALID_REQUEST", "Invoice id is required", init);

  try {
    await deleteInvoice(
      db,
      {
        organizationId: apiContext.identity.workspaceId,
        userId: apiContext.identity.userId || "",
        ipAddress: getClientIp(request),
        source: "api-v1",
      },
      id,
    );
    return apiNoContent({ ...init, status: 204 });
  } catch (error) {
    return domainFailure(error, init) ?? apiError("INTERNAL_ERROR", "Unable to delete invoice", { ...init, status: 500 });
  }
}
