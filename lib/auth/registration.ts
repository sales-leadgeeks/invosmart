import type { Db } from "@/lib/db";
import { getPlatformAdminUserIds } from "@/lib/devtools/access";
import { hashInvitationToken } from "@/lib/team/invitations";

type Reader = Pick<Db, "user" | "organization" | "workspaceInvitation">;

/** Anyone may create an account. Without REGISTRATION=open it takes an invitation. */
export const isRegistrationOpen = (): boolean => process.env.REGISTRATION?.trim().toLowerCase() === "open";

/**
 * Whose invitations count: only those to a workspace that a platform
 * administrator owns. Everyone owns a workspace and can invite to it, so
 * otherwise each invited person could let in anybody.
 */
const ofAdministrator = () => ({
  closedAt: null,
  memberships: { some: { role: "OWNER" as const, userId: { in: [...getPlatformAdminUserIds()] } } },
});

/** Whether somebody without an account can join through an invitation to this workspace. */
export const admitsNewPeople = async (db: Reader, organizationId: string): Promise<boolean> =>
  isRegistrationOpen() || (await db.organization.count({ where: { id: organizationId, ...ofAdministrator() } })) > 0;

/** A new server has no one who could invite, so its first account is free. */
const isFirstAccount = async (db: Reader): Promise<boolean> => (await db.user.findFirst({ select: { id: true } })) === null;

const isInvited = async (db: Reader, proof: { tokenHash: string; email?: string } | { email: string }): Promise<boolean> =>
  (await db.workspaceInvitation.count({
    where: { ...proof, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() }, organization: ofAdministrator() },
  })) > 0;

/**
 * With the link of an invitation. `email` is left out while the form is still
 * empty; an account is only created for the address the invitation is for.
 */
export const mayRegisterWithLink = async (db: Reader, token: string | null, email?: string): Promise<boolean> =>
  isRegistrationOpen() ||
  (await isFirstAccount(db)) ||
  (token !== null && (await isInvited(db, { tokenHash: hashInvitationToken(token), ...(email === undefined ? {} : { email }) })));

/** With an address that is proven to be theirs, as Google does. Never for one that was only typed in. */
export const mayRegisterWithProvenEmail = async (db: Reader, email: string): Promise<boolean> =>
  isRegistrationOpen() || (await isFirstAccount(db)) || (await isInvited(db, { email }));

/** The token in the path of an invitation, which the sign-in and registration pages pass along. */
export const invitationTokenIn = (path: string | null): string | null => {
  if (!path) return null;
  const { pathname, searchParams } = new URL(path, "http://localhost");
  return pathname === "/app/workspace-invitations/accept" ? searchParams.get("token") : null;
};
