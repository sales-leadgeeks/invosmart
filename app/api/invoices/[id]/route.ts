import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { errorResponse, readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { getClientIp } from "@/lib/audit/auditLogger";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { getInvoiceForCurrentUser } from "@/lib/invoices/get-invoice";
import { deleteInvoice, updateInvoice } from "@/lib/invoices/service";
import { rateLimit } from "@/lib/rate-limit";
import { InvoiceStatusUpdateSchema, InvoiceUpdateSchema } from "@/lib/schemas";
import { enforceHttps } from "@/lib/security";
import { getRequestedOrganizationId } from "@/lib/workspaces";
import { withTiming } from "@/middleware/withTiming";
import { authOptions } from "@/server/auth";

type RouteContext = { params: Promise<{ id: string }> };

const getInvoice = async (request: NextRequest, context: RouteContext) => {
  const insecure = enforceHttps(request);
  if (insecure) return insecure;

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return errorResponse("Unauthorized", "UNAUTHORIZED", 401);

  const limited = await rateLimit(request, "invoices", { userId: session.user.id });
  if (limited) return limited;

  const result = await getInvoiceForCurrentUser({
    id: (await context.params).id,
    requestedOrganizationId: getRequestedOrganizationId(request),
    ipAddress: getClientIp(request),
  });
  if (result.ok) return NextResponse.json({ data: result.invoice });

  switch (result.reason) {
    case "unauthorized":
      return errorResponse("Unauthorized", "UNAUTHORIZED", 401);
    case "forbidden":
      return errorResponse("Workspace access denied", "WORKSPACE_ACCESS_DENIED", 403);
    case "invalid_id":
      return errorResponse("Missing invoice id", "INVALID_REQUEST", 400);
    case "not_found":
      return errorResponse("Invoice not found", "INVOICE_NOT_FOUND", 404);
  }
};

const options = { permission: "write", bucket: "invoices" } as const;

/** Replaces the invoice content. The server computes every amount. */
const putInvoice = workspaceRoute<{ id: string }>(options, async ({ request, actor, params }) => {
  const { id, issuedAt, ...content } = await readJson(request, InvoiceUpdateSchema);
  if (id !== params.id) throw new DomainError("INVOICE_ID_MISMATCH", "Invoice id mismatch");
  const invoice = await updateInvoice(db, actor, id, { ...content, issuedAt: new Date(issuedAt) });
  return NextResponse.json({ data: invoice });
});

/** Changes only the status; amounts, currency and items are never touched. */
const patchInvoice = workspaceRoute<{ id: string }>(options, async ({ request, actor, params }) => {
  const { status } = await readJson(request, InvoiceStatusUpdateSchema);
  return NextResponse.json({ data: await updateInvoice(db, actor, params.id, { status }) });
});

const removeInvoice = workspaceRoute<{ id: string }>(options, async ({ actor, params }) => {
  await deleteInvoice(db, actor, params.id);
  return new NextResponse(null, { status: 204 });
});

export const GET = withTiming(getInvoice);
export const PUT = withTiming(putInvoice);
export const PATCH = withTiming(patchInvoice);
export const DELETE = withTiming(removeInvoice);
