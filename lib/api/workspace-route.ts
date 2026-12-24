import { getServerSession } from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type z } from "zod";

import { getClientIp } from "@/lib/audit/auditLogger";
import { DomainError } from "@/lib/errors";
import type { InvoiceActor } from "@/lib/invoices/service";
import { rateLimit } from "@/lib/rate-limit";
import { enforceHttps } from "@/lib/security";
import {
  hasWorkspacePermission,
  resolveWorkspaceContext,
  resolveWorkspaceContextForRequest,
  workspaceScope,
  type WorkspacePermission,
} from "@/lib/workspaces";
import { authOptions } from "@/server/auth";

/**
 * Wrapper for session API routes that act on one workspace. It applies, in this
 * order: HTTPS, session, rate limit per user, membership (always read from the
 * database) and permission. The handler gets a scope that is already safe to query with.
 */
export type WorkspaceRouteContext<Params> = {
  request: NextRequest;
  params: Params;
  actor: InvoiceActor;
  /** For what depends on the role beyond the permission of the route. */
  can: (permission: WorkspacePermission) => boolean;
  scope: ReturnType<typeof workspaceScope>;
  /** Null only for pre-workspace rows in WORKSPACE_AUTH_MODE=compat. */
  organizationId: string | null;
  email: string | null;
};

type WorkspaceRouteOptions<Params> = {
  permission: WorkspacePermission;
  /** Rate-limit bucket; lib/rate-limit.ts holds the limits. */
  bucket: string;
  maxRequests?: number;
  /** The path parameter that names the workspace (`/api/workspaces/[id]/...`). */
  workspaceParam?: keyof Params & string;
};

export const errorResponse = (error: string, code: string, status: number, details?: unknown) =>
  NextResponse.json({ error, code, ...(details === undefined ? {} : { details }) }, { status });

/** Parses the JSON body, throwing what `workspaceRoute` turns into a 400. */
export const readJson = async <Schema extends z.ZodType>(request: Pick<Request, "json">, schema: Schema): Promise<z.output<Schema>> => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new DomainError("INVALID_JSON", "Request body must be valid JSON");
  }
  return schema.parse(body);
};

/** For endpoints whose body is optional: an empty request is `{}`. */
export const readOptionalJson = async <Schema extends z.ZodType>(request: Request, schema: Schema): Promise<z.output<Schema>> => {
  const text = await request.text();
  if (!text.trim()) return schema.parse({});
  return readJson(new Response(text), schema);
};

/** The JSON body for an expected failure, or null when `error` is a bug. */
export const toErrorResponse = (error: unknown): NextResponse | null => {
  if (error instanceof DomainError) {
    const { message, code, status, field } = error;
    return NextResponse.json({ error: message, code, ...(field ? { field } : {}) }, { status });
  }
  if (error instanceof ZodError) return errorResponse("Invalid request", "INVALID_REQUEST", 400, error.flatten());
  return null;
};

export const workspaceRoute =
  <Params extends object = object>(
    options: WorkspaceRouteOptions<Params>,
    handler: (context: WorkspaceRouteContext<Params>) => Promise<Response>,
  ) =>
  async (request: NextRequest, routeContext: { params: Promise<Params> }): Promise<Response> => {
    const insecure = enforceHttps(request);
    if (insecure) return insecure;

    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return errorResponse("Unauthorized", "UNAUTHORIZED", 401);

    const limited = await rateLimit(request, options.bucket, { userId, maxRequests: options.maxRequests });
    if (limited) return limited;

    const params = ((await (routeContext as typeof routeContext | undefined)?.params) ?? {}) as Params;
    const workspace = options.workspaceParam
      ? await resolveWorkspaceContext(userId, String(params[options.workspaceParam]))
      : await resolveWorkspaceContextForRequest(request, session);
    // A workspace named in the path that the user does not belong to looks like
    // one that does not exist.
    if (!workspace && options.workspaceParam) return errorResponse("Workspace not found", "WORKSPACE_NOT_FOUND", 404);
    if (!workspace || !hasWorkspacePermission(workspace.role, options.permission)) {
      return errorResponse("Workspace access denied", "WORKSPACE_ACCESS_DENIED", 403);
    }

    try {
      return await handler({
        request,
        params,
        can: (permission) => hasWorkspacePermission(workspace.role, permission),
        scope: workspaceScope(workspace),
        organizationId: workspace.organizationId,
        email: session.user?.email ?? null,
        actor: {
          organizationId: workspace.organizationId,
          userId,
          ipAddress: getClientIp(request),
          source: "app",
        },
      });
    } catch (error) {
      const response = toErrorResponse(error);
      if (response) return response;
      throw error;
    }
  };
