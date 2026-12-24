import { getServerSession } from "next-auth";
import { NextResponse, type NextRequest } from "next/server";

import { errorResponse, toErrorResponse } from "@/lib/api/workspace-route";
import { getClientIp, logAuditEvent } from "@/lib/audit/auditLogger";
import { db } from "@/lib/db";
import { publish } from "@/lib/events/publish";
import { rateLimit } from "@/lib/rate-limit";
import { hashInvitationToken, invitationProblem, invitationUsed } from "@/lib/team/invitations";
import { authOptions } from "@/server/auth";

const accept = async (token: string, userId: string, email: string) => {
  const invitation = await db.workspaceInvitation.findUnique({ where: { tokenHash: hashInvitationToken(token) } });
  const problem = invitationProblem(invitation, email);
  if (!invitation || problem) throw problem;

  const { id, organizationId, role } = invitation;
  return db.$transaction(async (tx) => {
    const claimed = await tx.workspaceInvitation.updateMany({
      where: { id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { acceptedAt: new Date() },
    });
    if (claimed.count !== 1) throw invitationUsed();

    const membership = await tx.membership.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId, role },
      // Someone who is already a member keeps their role.
      update: {},
      include: { organization: true, user: { select: { name: true, email: true } } },
    });
    await publish(tx, organizationId, [
      {
        id: `joined_${id}`,
        notification: {
          type: "memberJoined",
          href: `/app/workspaces/${organizationId}`,
          data: { name: membership.user.name || membership.user.email },
          exceptUserId: userId,
          managersOnly: true,
        },
      },
    ]);
    return { membership, invitationId: id };
  });
};

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !session.user.email) return errorResponse("Unauthorized", "UNAUTHORIZED", 401);
  const userId = session.user.id;
  const limited = await rateLimit(request, "team", { userId });
  if (limited) return limited;
  try {
    const { membership, invitationId } = await accept((await params).token, userId, session.user.email);
    void logAuditEvent({
      tenantId: membership.organizationId,
      userId,
      action: "WORKSPACE_INVITATION_ACCEPT",
      entity: "WorkspaceInvitation",
      entityId: invitationId,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ data: membership });
  } catch (error) {
    const response = toErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
