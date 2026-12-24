import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { logAuditEvent } from "@/lib/audit/auditLogger";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { EmailSchema } from "@/lib/schemas";
import { createInvitationToken } from "@/lib/team/invitations";

const InvitationSchema = z.object({ email: EmailSchema, role: z.enum(["ADMIN", "MEMBER", "VIEWER"]).default("MEMBER") });

type Params = { id: string };

const invitationFields = { id: true, email: true, role: true, expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true } as const;

export const GET = workspaceRoute<Params>({ permission: "manage_members", bucket: "team", workspaceParam: "id" }, async ({ params }) =>
  NextResponse.json({
    data: await db.workspaceInvitation.findMany({ where: { organizationId: params.id }, orderBy: { createdAt: "desc" }, select: invitationFields }),
  }),
);

export const POST = workspaceRoute<Params>({ permission: "manage_members", bucket: "team", workspaceParam: "id" }, async ({ request, params, actor }) => {
  const { email, role } = await readJson(request, InvitationSchema);
  if (role === "ADMIN" && !(await db.membership.findFirst({ where: { organizationId: params.id, userId: actor.userId, role: "OWNER" } }))) {
    throw new DomainError("ADMIN_NEEDS_OWNER", "Only an owner can make someone an admin", 403);
  }
  if (await db.membership.findFirst({ where: { organizationId: params.id, user: { email } } })) {
    throw new DomainError("ALREADY_MEMBER", "This person is already a member", 409, "email");
  }
  const open = { organizationId: params.id, email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } };
  if (await db.workspaceInvitation.findFirst({ where: open })) {
    throw new DomainError("INVITATION_EXISTS", "An active invitation already exists for this email", 409, "email");
  }

  const { token, ...stored } = createInvitationToken();
  const invitation = await db.workspaceInvitation.create({
    data: { organizationId: params.id, email, role, invitedById: actor.userId, ...stored },
    select: invitationFields,
  });
  void logAuditEvent({
    tenantId: params.id,
    userId: actor.userId,
    action: "WORKSPACE_INVITATION_CREATE",
    entity: "WorkspaceInvitation",
    entityId: invitation.id,
    details: { email, role },
    ipAddress: actor.ipAddress,
  });
  // The only time the token leaves the server; whoever invites sends the link.
  return NextResponse.json({ data: invitation, token }, { status: 201 });
});
