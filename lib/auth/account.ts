import { logAuditEvent, AuditAction, AuditEntity } from "@/lib/audit/auditLogger";
import { afterResponse } from "@/lib/after-response";
import type { Db, DbTx } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";
import { DomainError, notFoundError } from "@/lib/errors";
import { hash, verify } from "@/lib/hash";
import type { Locale } from "@/lib/i18n/core";
import type { RegisterInput } from "@/lib/schemas";
import { createUserWithPersonalWorkspace, isUniqueConstraintError, type WorkspaceDatabase } from "@/lib/workspaces";

import { requireEmailConfigured, sendAccountLink, sendAccountNotice } from "./account-mail";
import { mayRegisterWithLink } from "./registration";
import { findToken, linkExpiredError, spendToken } from "./tokens";

/** Who is asking, for the audit log and the language of the emails. */
export type AccountRequest = { ipAddress: string | null; locale: Locale };
export type AccountActor = AccountRequest & { userId: string };

export const auditAccount = (userId: string, action: string, { ipAddress }: AccountRequest, details: Record<string, unknown> = {}) =>
  void logAuditEvent({ userId, action, entity: AuditEntity.USER, entityId: userId, details, ipAddress });

/** The columns of an account without two-factor. */
export const TWO_FACTOR_OFF = { twoFactorSecret: null, twoFactorEnabledAt: null, twoFactorLastStep: null } as const;

const accountSelect = { id: true, name: true, email: true, password: true, emailVerifiedAt: true } as const;

export const loadAccount = async (db: Db, userId: string) => {
  const account = await db.user.findUnique({ where: { id: userId }, select: accountSelect });
  if (!account) throw notFoundError("Account");
  return account;
};

export const requirePassword = async (account: { password: string | null }, password: string, field: string) => {
  if (!account.password) throw new DomainError("ACCOUNT_USES_GOOGLE", "This account signs in with Google and has no password", 409);
  if (!(await verify(password, account.password))) throw new DomainError("WRONG_PASSWORD", "The password is not correct", 403, field);
};

/** Asked again before something that cannot be undone: the password, or the address of an account without one. */
export const confirmIdentity = async (db: Db, userId: string, confirm: string) => {
  const account = await loadAccount(db, userId);
  if (account.password) await requirePassword(account, confirm, "confirm");
  else if (confirm.trim().toLowerCase() !== account.email) {
    throw new DomainError("CONFIRMATION_MISMATCH", "Enter the email address of the account to confirm", 400, "confirm");
  }
  return account;
};

/**
 * Creates an account. An address that already has one gets an email instead of
 * a second account, and the caller cannot tell the difference: that would say
 * who uses the app.
 */
export const registerAccount = async (db: Db, input: RegisterInput, request: AccountRequest): Promise<void> => {
  const { name, email, invitation } = input;
  // Before the address is looked up, so a refusal says nothing about it.
  if (!(await mayRegisterWithLink(db, invitation ?? null, email))) {
    throw new DomainError("REGISTRATION_BY_INVITATION", "A new account needs an invitation for this address", 403);
  }
  const password = await hash(input.password);
  // Greets the owner by the name on the account, never by the one just typed in.
  const tellOwner = (ownerName: string | null) =>
    afterResponse(() => sendAccountNotice("accountExists", { to: email, name: ownerName, locale: request.locale }));
  const owner = await db.user.findUnique({ where: { email }, select: { name: true } });
  if (owner) return tellOwner(owner.name);

  try {
    const user = await createUserWithPersonalWorkspace<{ id: string; name: string | null; email: string }>(
      { name, email, password, locale: request.locale },
      db as unknown as WorkspaceDatabase,
    );
    void logAuditEvent({
      // The personal workspace created with the account, so its audit log lists the entry.
      tenantId: user.activeOrganizationId,
      userId: user.id,
      action: AuditAction.AUTH_REGISTER,
      entity: AuditEntity.USER,
      entityId: user.id,
      details: { email, name },
      ipAddress: request.ipAddress,
    });
    if (isEmailConfigured()) afterResponse(() => sendAccountLink(db, user, "CONFIRM_EMAIL", email, request.locale));
  } catch (error) {
    // Lost a race with another registration for this address.
    if (!isUniqueConstraintError(error)) throw error;
    tellOwner(null);
  }
};

/** Emails a reset link when `email` has an account. The caller learns nothing either way. */
export const requestPasswordReset = (db: Db, email: string, request: AccountRequest): void => {
  requireEmailConfigured();
  afterResponse(async () => {
    const user = await db.user.findUnique({ where: { email }, select: accountSelect });
    if (!user) return;
    if (!user.password) {
      await sendAccountNotice("signInWithGoogle", { to: email, name: user.name, locale: request.locale });
      return;
    }
    auditAccount(user.id, "AUTH_PASSWORD_RESET_REQUEST", request);
    await sendAccountLink(db, user, "RESET_PASSWORD", email, request.locale);
  });
};

/**
 * Ends what would let whoever set up an account keep reading its workspaces
 * without signing in: API keys, webhooks, Slack and open invitations. People
 * who already joined stay, and are listed on the team page.
 */
const closeSideDoors = async (tx: DbTx, userId: string) => {
  const where = { organization: { memberships: { some: { userId, role: "OWNER" as const } } } };
  const now = new Date();
  await tx.apiKey.updateMany({ where: { ...where, revokedAt: null }, data: { revokedAt: now } });
  await tx.webhookEndpoint.updateMany({ where, data: { enabled: false } });
  await tx.workspaceNotificationEndpoint.updateMany({ where, data: { enabled: false } });
  await tx.workspaceInvitation.updateMany({ where: { ...where, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });
};

/**
 * Sets a new password through an emailed link and signs out every session.
 *
 * Two-factor stays on, unless this is the first proof that the address belongs
 * to the person: whoever set the account up before may have registered an
 * address that is not theirs, and must neither keep its owner out nor keep access.
 */
export const resetPassword = async (
  db: Db,
  token: string,
  newPassword: string,
  request: AccountRequest,
): Promise<{ id: string; sessionVersion: number }> => {
  // Refuse a bad link before paying for the hash.
  if (!(await findToken(db, token, "RESET_PASSWORD"))) throw linkExpiredError();
  const password = await hash(newPassword);
  const user = await db.$transaction(async (tx) => {
    const link = await spendToken(tx, token, "RESET_PASSWORD");
    const account = await tx.user.findUniqueOrThrow({ where: { id: link.userId }, select: accountSelect });
    // The address was changed after the email went out.
    if (account.email !== link.email) throw linkExpiredError();
    const firstProof = account.emailVerifiedAt === null;
    await tx.accountToken.deleteMany({ where: { userId: account.id } });
    if (firstProof) {
      await tx.recoveryCode.deleteMany({ where: { userId: account.id } });
      await closeSideDoors(tx, account.id);
    }
    return tx.user.update({
      where: { id: account.id },
      data: {
        password,
        sessionVersion: { increment: 1 },
        ...(firstProof ? { emailVerifiedAt: new Date(), ...TWO_FACTOR_OFF } : {}),
      },
      select: { ...accountSelect, sessionVersion: true },
    });
  });
  auditAccount(user.id, "AUTH_PASSWORD_RESET", request);
  afterResponse(() => sendAccountNotice("passwordChanged", { to: user.email, name: user.name, locale: request.locale }));
  return { id: user.id, sessionVersion: user.sessionVersion };
};

/** Changes the password of a signed-in person and signs out every session, this one included. */
export const changePassword = async (db: Db, actor: AccountActor, input: { currentPassword: string; newPassword: string }): Promise<void> => {
  const account = await loadAccount(db, actor.userId);
  await requirePassword(account, input.currentPassword, "currentPassword");
  const password = await hash(input.newPassword);
  await db.$transaction([
    db.user.update({ where: { id: account.id }, data: { password, sessionVersion: { increment: 1 } } }),
    db.accountToken.deleteMany({ where: { userId: account.id, purpose: "RESET_PASSWORD" } }),
  ]);
  auditAccount(account.id, "AUTH_PASSWORD_CHANGE", actor);
  afterResponse(() => sendAccountNotice("passwordChanged", { to: account.email, name: account.name, locale: actor.locale }));
};

export const signOutEverywhere = async (db: Db, actor: AccountActor): Promise<void> => {
  await db.user.update({ where: { id: actor.userId }, data: { sessionVersion: { increment: 1 } } });
  auditAccount(actor.userId, "AUTH_SESSIONS_REVOKE", actor);
};

export const updateAccountName = async (db: Db, actor: AccountActor, name: string): Promise<void> => {
  await db.user.update({ where: { id: actor.userId }, data: { name } });
  auditAccount(actor.userId, "ACCOUNT_UPDATE", actor, { name });
};

/** Sends the confirmation link for the current address again, and says when that fails. */
export const resendConfirmation = async (db: Db, actor: AccountActor): Promise<void> => {
  requireEmailConfigured();
  const account = await loadAccount(db, actor.userId);
  if (account.emailVerifiedAt) return;
  await sendAccountLink(db, account, "CONFIRM_EMAIL", account.email, actor.locale);
};

/**
 * Emails a link to the new address; opening it makes the change. An address
 * that already has an account gets a notice instead, and the answer is the same.
 */
export const requestEmailChange = async (db: Db, actor: AccountActor, input: { email: string; password: string }): Promise<void> => {
  requireEmailConfigured();
  const account = await loadAccount(db, actor.userId);
  await requirePassword(account, input.password, "password");
  const { email } = input;
  if (email === account.email) throw new DomainError("EMAIL_UNCHANGED", "This is already the address of the account", 400, "email");
  auditAccount(account.id, "ACCOUNT_EMAIL_CHANGE_REQUEST", actor, { email });
  afterResponse(async () => {
    const owner = await db.user.findUnique({ where: { email }, select: { name: true } });
    if (owner) await sendAccountNotice("accountExists", { to: email, name: owner.name, locale: actor.locale });
    else await sendAccountLink(db, account, "CONFIRM_EMAIL", email, actor.locale);
  });
};

/**
 * Uses a confirmation link: confirms the current address, or switches to the
 * new one it was sent to. Switching also needs the session of the account:
 * otherwise a mistyped address would hand the account to a stranger.
 */
export const confirmEmail = async (db: Db, token: string, request: AccountRequest, signedInUserId: string | null): Promise<void> => {
  const { link, previous } = await db
    .$transaction(async (tx) => {
      const link = await spendToken(tx, token, "CONFIRM_EMAIL");
      const previous = await tx.user.findUniqueOrThrow({ where: { id: link.userId }, select: accountSelect });
      if (link.email !== previous.email && signedInUserId !== link.userId) {
        throw new DomainError("SIGN_IN_TO_CONFIRM", "Sign in to finish changing the address", 401);
      }
      await tx.user.update({ where: { id: link.userId }, data: { email: link.email, emailVerifiedAt: new Date() } });
      // Links to an older address must not undo this, or reset the password from there.
      if (link.email !== previous.email) await tx.accountToken.deleteMany({ where: { userId: link.userId } });
      return { link, previous };
    })
    .catch((error: unknown) => {
      if (isUniqueConstraintError(error)) throw new DomainError("EMAIL_IN_USE", "This address now belongs to another account", 409);
      throw error;
    });
  if (link.email === previous.email) {
    auditAccount(link.userId, "AUTH_EMAIL_CONFIRM", request, { email: link.email });
    return;
  }
  auditAccount(link.userId, "ACCOUNT_EMAIL_CHANGE", request, { from: previous.email, to: link.email });
  afterResponse(() => sendAccountNotice("emailChanged", { to: previous.email, name: previous.name, locale: request.locale }, link.email));
};
