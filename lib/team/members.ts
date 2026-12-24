import type { Membership, WorkspaceRole } from "@prisma/client";
import { z } from "zod";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { publish } from "@/lib/events/publish";
import { hasWorkspacePermission } from "@/lib/workspaces";

import { createInvitationToken, hashInvitationToken } from "./invitations";

type TeamActor = { organizationId: string; userId: string; ipAddress?: string | null };

/** OWNER is not in the list: it changes hands in lib/workspace-closing.ts. */
export const AssignableRole = z.enum(["ADMIN", "MEMBER", "VIEWER"]);
type AssignableRole = z.infer<typeof AssignableRole>;

export const InvitationSchema = z.object({ email: z.string().trim().toLowerCase().max(320).email(), role: AssignableRole.default("MEMBER") });

const audit = ({ organizationId, userId, ipAddress }: TeamActor, action: string, entity: "Membership" | "WorkspaceInvitation", entityId: string, details: Record<string, unknown> = {}) =>
  void logAuditEvent({ tenantId: organizationId, userId, action, entity, entityId, ipAddress, details });

const roleOf = async (db: Pick<DbTx, "membership">, { organizationId, userId }: TeamActor): Promise<WorkspaceRole> =>
  (await db.membership.findUniqueOrThrow({ where: { organizationId_userId: { organizationId, userId } }, select: { role: true } })).role;

const assertMayAssign = async (db: Pick<DbTx, "membership">, actor: TeamActor, role: AssignableRole) => {
  if (role === "ADMIN" && (await roleOf(db, actor)) !== "OWNER") {
    throw new DomainError("ADMIN_NEEDS_OWNER", "Only the owner can appoint an administrator", 403);
  }
};

const findMember = async (tx: DbTx, { organizationId }: TeamActor, id: string): Promise<Membership> => {
  // Locked, so an ownership transfer cannot happen between the check and the change.
  await tx.$queryRaw`SELECT 1 FROM "Membership" WHERE "id" = ${id} AND "organizationId" = ${organizationId} FOR UPDATE`;
  const member = await tx.membership.findFirst({ where: { id, organizationId } });
  if (!member) throw notFoundError("Membership");
  return member;
};

/** A key acts for the person who created it, so it ends with their right to manage the workspace. */
const revokeKeys = (tx: DbTx, { organizationId, userId }: Membership) =>
  tx.apiKey.updateMany({ where: { organizationId, createdById: userId, revokedAt: null }, data: { revokedAt: new Date() } });

export const changeMemberRole = async (db: Db, actor: TeamActor, id: string, role: AssignableRole): Promise<Membership> => {
  const updated = await db.$transaction(async (tx) => {
    const member = await findMember(tx, actor, id);
    if (member.role === "OWNER") throw new DomainError("OWNER_ROLE_FIXED", "The owner's role cannot be changed", 403);
    await assertMayAssign(tx, actor, role);
    if (!hasWorkspacePermission(role, "manage_workspace")) await revokeKeys(tx, member);
    return tx.membership.update({ where: { id }, data: { role } });
  });
  audit(actor, "WORKSPACE_MEMBER_ROLE_UPDATE", "Membership", id, { role });
  return updated;
};

export const removeMember = async (db: Db, actor: TeamActor, id: string): Promise<void> => {
  await db.$transaction(async (tx) => {
    const member = await findMember(tx, actor, id);
    if (member.role === "OWNER") throw new DomainError("OWNER_ROLE_FIXED", "The owner cannot be removed", 409);
    await revokeKeys(tx, member);
    await tx.membership.delete({ where: { id } });
  });
  audit(actor, "WORKSPACE_MEMBER_REMOVE", "Membership", id);
};

const openInvitation = (now = new Date()) => ({ acceptedAt: null, revokedAt: null, expiresAt: { gt: now } });

/** The token is only in the answer; the database keeps its hash. */
export const createInvitation = async (db: Db, actor: TeamActor, { email, role }: z.output<typeof InvitationSchema>) => {
  const { organizationId } = actor;
  await assertMayAssign(db, actor, role);
  if (await db.membership.findFirst({ where: { organizationId, user: { email } }, select: { id: true } })) {
    throw new DomainError("ALREADY_MEMBER", "This person is already a member", 409, "email");
  }
  if (await db.workspaceInvitation.findFirst({ where: { organizationId, email, ...openInvitation() }, select: { id: true } })) {
    throw new DomainError("INVITATION_PENDING", "An active invitation already exists for this email", 409, "email");
  }
  const { token, tokenHash, expiresAt } = createInvitationToken();
  const invitation = await db.workspaceInvitation.create({
    data: { organizationId, email, role, tokenHash, expiresAt, invitedById: actor.userId },
    select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
  });
  audit(actor, "WORKSPACE_INVITATION_CREATE", "WorkspaceInvitation", invitation.id, { email, role });
  return { invitation, token };
};

export const revokeInvitation = async (db: Db, actor: TeamActor, id: string): Promise<void> => {
  const { count } = await db.workspaceInvitation.updateMany({ where: { id, organizationId: actor.organizationId, ...openInvitation() }, data: { revokedAt: new Date() } });
  if (count === 0) throw notFoundError("Invitation");
  audit(actor, "WORKSPACE_INVITATION_REVOKE", "WorkspaceInvitation", id);
};

type InvitationState = { email: string; acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date };

/** Why the person with this address cannot use an invitation, or null when they can. */
export const invitationProblem = (invitation: InvitationState | null, email: string): DomainError | null => {
  if (!invitation) return notFoundError("Invitation");
  if (invitation.email.toLowerCase() !== email.toLowerCase()) return new DomainError("INVITATION_OTHER_EMAIL", "The invitation is for another address", 403);
  if (invitation.acceptedAt) return new DomainError("INVITATION_USED", "The invitation was already used", 409);
  if (invitation.revokedAt || invitation.expiresAt <= new Date()) return new DomainError("INVITATION_EXPIRED", "The invitation is no longer valid", 410);
  return null;
};

/** Joins the workspace of an invitation. Someone who already is a member keeps the role they have. */
export const acceptInvitation = async (db: Db, { userId, ipAddress }: Omit<TeamActor, "organizationId">, token: string) => {
  const invitation = await db.workspaceInvitation.findUnique({ where: { tokenHash: hashInvitationToken(token) } });
  const { email } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const problem = invitationProblem(invitation, email);
  if (!invitation || problem) throw problem;
  const { id, organizationId, role } = invitation;

  const membership = await db.$transaction(async (tx) => {
    const { count } = await tx.workspaceInvitation.updateMany({ where: { id, ...openInvitation() }, data: { acceptedAt: new Date() } });
    if (count === 0) throw new DomainError("INVITATION_USED", "The invitation was already used", 409);
    const joined = await tx.membership.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId, role },
      update: {},
      include: { organization: true, user: { select: { name: true, email: true } } },
    });
    await publish(tx, organizationId, [
      {
        id: `joined_${id}`,
        notification: {
          type: "memberJoined",
          href: `/app/workspaces/${organizationId}`,
          data: { name: joined.user.name || joined.user.email },
          exceptUserId: userId,
          managersOnly: true,
        },
      },
    ]);
    return joined;
  });
  audit({ organizationId, userId, ipAddress }, "WORKSPACE_INVITATION_ACCEPT", "WorkspaceInvitation", id);
  return membership;
};
