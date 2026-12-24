import type { Prisma } from "@prisma/client";

import { appUrl } from "@/lib/app-url";
import { logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { documentRelations } from "@/lib/invoices/issuer";
import { invoiceScope, type InvoiceActor } from "@/lib/invoices/service";
import { createLinkToken, verifyLinkToken } from "@/lib/signed-links";
import { inOpenWorkspace } from "@/lib/workspaces";

/** The portal shows everything a client is billed, so its link lasts, and can be ended. */
const PORTAL_LINK_DAYS = 365;

export const portalLink = ({ id, portalVersion }: { id: string; portalVersion: number }): string => {
  const url = new URL(appUrl(`/share/clients/${encodeURIComponent(id)}`));
  url.searchParams.set("token", createLinkToken({ kind: "portal", id, version: portalVersion }, PORTAL_LINK_DAYS));
  return url.toString();
};

const portalRelations = { organization: documentRelations.organization, user: documentRelations.user } as const;

/** The client with its workspace, for a verified link or a member of the workspace. */
export const loadPortalClient = (db: Pick<Db, "client">, where: { id: string; organizationId?: string; userId?: string; OR?: Prisma.ClientWhereInput[] }) =>
  db.client.findFirst({ where, include: portalRelations });

export type PortalClient = NonNullable<Awaited<ReturnType<typeof loadPortalClient>>>;

/**
 * The client a portal token opens, or null. The version is in the row, so the
 * row is read before the token is checked; both failures look the same.
 */
export const openPortal = async (db: Pick<Db, "client">, id: string, token: string | null | undefined): Promise<PortalClient | null> => {
  if (!token || !id || id.length > 200) return null;
  const client = await loadPortalClient(db, { id, ...inOpenWorkspace });
  return client && verifyLinkToken(token, { kind: "portal", id, version: client.portalVersion }) ? client : null;
};

/** Rows of the client's own workspace only, or of its user before workspaces. */
export const portalScope = ({ organizationId, userId }: { organizationId: string | null; userId: string }) =>
  organizationId ? { organizationId } : { userId };

/** Ends every portal link of the client and returns a new one. */
export const resetPortalLink = async (db: Db, actor: InvoiceActor, id: string): Promise<string> => {
  const { count } = await db.client.updateMany({ where: { id, ...invoiceScope(actor) }, data: { portalVersion: { increment: 1 } } });
  if (count === 0) throw notFoundError("Client");
  const client = await db.client.findUniqueOrThrow({ where: { id }, select: { id: true, portalVersion: true } });
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action: "CLIENT_PORTAL_RESET",
    entity: "Client",
    entityId: id,
    ipAddress: actor.ipAddress,
  });
  return portalLink(client);
};
