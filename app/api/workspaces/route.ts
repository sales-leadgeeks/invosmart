import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

import { authOptions } from "@/server/auth";
import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { CurrencySchema } from "@/lib/schemas";
import { newWorkspaceSettings } from "@/lib/workspace-provisioning";
import { resolveWorkspaceContext } from "@/lib/workspaces";
import { logAuditEvent } from "@/lib/audit/auditLogger";

const workspaceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  defaultCurrency: CurrencySchema,
});

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return unauthorized();

  const memberships = await db.membership.findMany({
    where: { userId },
    include: { organization: true },
    orderBy: { createdAt: "asc" },
  });

  // Provisioning is idempotent in the resolver and keeps old accounts usable
  // when the additive migration was deployed without a seed pass.
  if (memberships.length === 0) {
    await resolveWorkspaceContext(userId);
    const provisioned = await db.membership.findMany({
      where: { userId },
      include: { organization: true },
      orderBy: { createdAt: "asc" },
    });
    const user = await db.user.findUnique({ where: { id: userId }, select: { activeOrganizationId: true } });
    return NextResponse.json({
      data: provisioned.map((membership) => ({
        ...membership,
        active: membership.organizationId === user?.activeOrganizationId,
      })),
    });
  }

  const user = await db.user.findUnique({ where: { id: userId }, select: { activeOrganizationId: true } });
  return NextResponse.json({
    data: memberships.map((membership) => ({
      ...membership,
      active: membership.organizationId === user?.activeOrganizationId,
    })),
  });
}

/** Creates a workspace that the caller owns, and switches to it. */
export const POST = accountRoute("workspace-create", async ({ request, actor }) => {
  const { name, defaultCurrency } = await readJson(request, workspaceSchema);
  const created = await db.$transaction(async (tx) => {
    const organization = await tx.organization.create({ data: { name, ...newWorkspaceSettings(defaultCurrency) } });
    const membership = await tx.membership.create({
      data: { organizationId: organization.id, userId: actor.userId, role: "OWNER" },
      include: { organization: true },
    });
    await tx.user.update({ where: { id: actor.userId }, data: { activeOrganizationId: organization.id } });
    return membership;
  });
  void logAuditEvent({
    tenantId: created.organizationId,
    userId: actor.userId,
    action: "WORKSPACE_CREATE",
    entity: "Organization",
    entityId: created.organizationId,
    ipAddress: actor.ipAddress,
    details: { name },
  });
  return NextResponse.json({ data: created }, { status: 201 });
});
