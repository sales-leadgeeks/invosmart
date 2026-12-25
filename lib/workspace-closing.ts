import { AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import { confirmIdentity } from "@/lib/auth/account";
import { deletedAddress } from "@/lib/auth/deleted-address";
import type { Db, DbTx } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { handOverSchedules } from "@/lib/recurring/service";
import { endDelegatedAccess } from "@/lib/team/delegated-access";
import { provisionPersonalWorkspace, type WorkspaceDatabase } from "@/lib/workspaces";

type OwnerActor = { organizationId: string; userId: string; ipAddress?: string | null };

const CLOSING_TIMEOUT_MS = 30_000;

/** Locks the workspace, so two owners' decisions cannot cross, and checks that the actor still owns it. */
const lockOwned = async (tx: DbTx, { organizationId, userId }: OwnerActor) => {
  await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE "id" = ${organizationId} FOR UPDATE`;
  const owner = await tx.membership.findFirst({ where: { organizationId, userId, role: "OWNER" } });
  if (!owner) throw notFoundError("Workspace");
  return owner;
};

/**
 * Closes a workspace: every member loses access and everything is erased that
 * is not a financial record. Issued invoices with their payments, receipts and
 * credit notes stay, and so do expenses and the clients they name; the
 * retention job erases them later (lib/retention/closed-workspaces.ts).
 */
export const closeInTransaction = async (tx: DbTx, organizationId: string, now: Date): Promise<void> => {
  const where = { organizationId };
  await tx.apiKey.deleteMany({ where });
  await tx.webhookEndpoint.deleteMany({ where });
  await tx.workspaceNotificationEndpoint.deleteMany({ where });
  await tx.invoiceReminderRule.deleteMany({ where });
  await tx.workspaceInvitation.deleteMany({ where });
  await tx.notification.deleteMany({ where });
  await tx.assistantMessage.deleteMany({ where });
  await tx.recurringInvoice.deleteMany({ where });
  await tx.quote.deleteMany({ where });
  await tx.invoiceTemplate.deleteMany({ where });
  await tx.invoice.deleteMany({ where: { ...where, status: "DRAFT", payments: { none: {} } } });
  await tx.client.deleteMany({ where: { ...where, invoices: { none: {} }, expenses: { none: {} } } });
  await tx.organization.update({ where: { id: organizationId }, data: { closedAt: now } });
  await tx.user.updateMany({ where: { activeOrganizationId: organizationId }, data: { activeOrganizationId: null } });
  await tx.membership.deleteMany({ where });
};

const auditClosing = ({ organizationId, userId, ipAddress }: OwnerActor, reason: "closed" | "account_deleted") =>
  void logAuditEvent({ tenantId: organizationId, userId, action: "WORKSPACE_CLOSE", entity: "Organization", entityId: organizationId, ipAddress, details: { reason } });

/** The owner closes the workspace. Members who have no other get a personal one. */
export const closeWorkspace = async (db: Db, actor: OwnerActor, confirm: string): Promise<void> => {
  await confirmIdentity(db, actor.userId, confirm);
  await db.$transaction(
    async (tx) => {
      await lockOwned(tx, actor);
      const members = await tx.membership.findMany({
        where: { organizationId: actor.organizationId },
        select: { user: { select: { id: true, name: true, email: true } } },
      });
      await closeInTransaction(tx, actor.organizationId, new Date());
      for (const { user } of members) await provisionPersonalWorkspace(user.id, user, tx as unknown as WorkspaceDatabase);
    },
    { timeout: CLOSING_TIMEOUT_MS },
  );
  auditClosing(actor, "closed");
};

/** Makes another member the owner; the previous owner stays as an admin. */
export const transferOwnership = async (db: Db, actor: OwnerActor, membershipId: string, confirm: string): Promise<void> => {
  await confirmIdentity(db, actor.userId, confirm);
  const target = await db.$transaction(async (tx) => {
    const owner = await lockOwned(tx, actor);
    const member = await tx.membership.findFirst({ where: { id: membershipId, organizationId: actor.organizationId } });
    if (!member) throw notFoundError("Membership");
    if (member.id === owner.id) throw new DomainError("ALREADY_OWNER", "This member already owns the workspace", 409);
    await tx.membership.update({ where: { id: owner.id }, data: { role: "ADMIN" } });
    return tx.membership.update({ where: { id: member.id }, data: { role: "OWNER" } });
  });
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action: "WORKSPACE_OWNER_TRANSFER",
    entity: "Membership",
    entityId: target.id,
    ipAddress: actor.ipAddress,
    details: { newOwnerId: target.userId },
  });
};

type DeletingActor = { userId: string; ipAddress: string | null };

/** Workspaces only this person belongs to close with the account; the others need a new owner first. */
export const loadOwnedWorkspaces = async (db: Pick<DbTx, "membership">, userId: string) => {
  const owned = await db.membership.findMany({
    where: { userId, role: "OWNER" },
    select: { organization: { select: { id: true, name: true, _count: { select: { memberships: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const workspaces = owned.map(({ organization: { id, name, _count } }) => ({ id, name, shared: _count.memberships > 1 }));
  return { shared: workspaces.filter(({ shared }) => shared), alone: workspaces.filter(({ shared }) => !shared) };
};

/**
 * Deletes an account. The row stays without personal data, because documents
 * in other people's workspaces name it as their creator.
 */
export const deleteAccount = async (db: Db, actor: DeletingActor, confirm: string): Promise<{ email: string; name: string | null }> => {
  const { userId } = actor;
  const account = await confirmIdentity(db, userId, confirm);
  const closed = await db.$transaction(
    async (tx) => {
      const now = new Date();
      const before = await loadOwnedWorkspaces(tx, userId);
      for (const { id } of [...before.shared, ...before.alone]) await lockOwned(tx, { organizationId: id, userId });
      // Read again under the locks: somebody may have joined or taken over.
      const { shared, alone } = await loadOwnedWorkspaces(tx, userId);
      if (shared.length > 0) throw new DomainError("OWNS_SHARED_WORKSPACES", "Hand over or close the workspaces you share with others first", 409);
      for (const { id } of alone) await closeInTransaction(tx, id, now);

      await handOverSchedules(tx, { userId });
      await tx.membership.deleteMany({ where: { userId } });
      await endDelegatedAccess(tx, { userId }, now);
      await tx.workspaceInvitation.deleteMany({ where: { invitedById: userId, acceptedAt: null } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.assistantMessage.deleteMany({ where: { userId } });
      await tx.accountToken.deleteMany({ where: { userId } });
      await tx.recoveryCode.deleteMany({ where: { userId } });
      await tx.user.update({
        where: { id: userId },
        data: {
          // Unique and unreachable, so the address can register again.
          email: deletedAddress(userId),
          name: null,
          password: null,
          emailVerifiedAt: null,
          logoUrl: null,
          primaryColor: null,
          fontFamily: null,
          twoFactorSecret: null,
          twoFactorEnabledAt: null,
          twoFactorLastStep: null,
          activeOrganizationId: null,
          mutedNotifications: [],
          sessionVersion: { increment: 1 },
          deletedAt: now,
        },
      });
      return alone;
    },
    { timeout: CLOSING_TIMEOUT_MS },
  );
  for (const { id } of closed) auditClosing({ organizationId: id, ...actor }, "account_deleted");
  void logAuditEvent({ userId, action: "ACCOUNT_DELETE", entity: AuditEntity.USER, entityId: userId, ipAddress: actor.ipAddress, details: { workspacesClosed: closed.length } });
  return { email: account.email, name: account.name };
};
