import { createHash, randomBytes } from "node:crypto";

import { renderSVG } from "uqr";

import { afterResponse } from "@/lib/after-response";
import type { Db, DbTx } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { decryptWorkspaceSecret, encryptWorkspaceSecret, getActiveKey } from "@/lib/team/secrets";

import { auditAccount, loadAccount, requirePassword, TWO_FACTOR_OFF, type AccountActor } from "./account";
import { sendAccountNotice } from "./account-mail";
import { createTotpSecret, matchTotp, toBase32, totpUri } from "./totp";

const RECOVERY_CODES = 10;
const RECOVERY_CODE_BYTES = 10;

/** Two-factor secrets are encrypted at rest, so the feature needs the server's encryption key. */
export const isTwoFactorAvailable = (): boolean => {
  try {
    return Boolean(getActiveKey());
  } catch {
    return false;
  }
};

const requireAvailable = () => {
  if (!isTwoFactorAvailable()) throw new DomainError("TWO_FACTOR_NOT_CONFIGURED", "The server has no encryption key for two-factor secrets", 503);
};

/** Recovery codes are 80 random bits, so a fast unsalted hash is enough to store them. */
const hashRecoveryCode = (code: string) => createHash("sha256").update(code.toUpperCase().replace(/[^A-Z2-7]/g, "")).digest("hex");

const createRecoveryCode = () => toBase32(randomBytes(RECOVERY_CODE_BYTES)).match(/.{4}/g)!.join("-");

const replaceRecoveryCodes = async (tx: DbTx, userId: string): Promise<string[]> => {
  const codes = Array.from({ length: RECOVERY_CODES }, createRecoveryCode);
  await tx.recoveryCode.deleteMany({ where: { userId } });
  await tx.recoveryCode.createMany({ data: codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })) });
  return codes;
};

export type TwoFactorSetup = { secret: string; qrCode: string };

/**
 * Creates the secret for an authenticator app. Nothing is required at sign-in
 * until a code has proven that the app has it. Needs the password: otherwise a
 * stolen session could lock the owner out.
 */
export const startTwoFactor = async (db: Db, actor: AccountActor, password: string): Promise<TwoFactorSetup> => {
  requireAvailable();
  const account = await loadAccount(db, actor.userId);
  await requirePassword(account, password, "password");
  const secret = createTotpSecret();
  const { count } = await db.user.updateMany({
    where: { id: account.id, twoFactorEnabledAt: null },
    data: { twoFactorSecret: encryptWorkspaceSecret(secret), twoFactorLastStep: null },
  });
  if (count !== 1) throw new DomainError("TWO_FACTOR_ENABLED", "Two-factor is already on", 409);
  const svg = renderSVG(totpUri(secret, account.email), { border: 2 });
  return { secret, qrCode: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` };
};

/** Turns two-factor on once a code from the app matches, and returns the recovery codes, which are shown once. */
export const enableTwoFactor = async (db: Db, actor: AccountActor, code: string): Promise<string[]> => {
  const account = await db.user.findUniqueOrThrow({
    where: { id: actor.userId },
    select: { email: true, name: true, twoFactorSecret: true, twoFactorEnabledAt: true },
  });
  if (!account.twoFactorSecret || account.twoFactorEnabledAt) throw new DomainError("TWO_FACTOR_NOT_STARTED", "Start the set-up again", 409);
  const step = matchTotp(decryptWorkspaceSecret(account.twoFactorSecret), code);
  if (step === null) throw new DomainError("WRONG_CODE", "The code is not correct", 400, "code");
  const codes = await db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: actor.userId, twoFactorSecret: account.twoFactorSecret, twoFactorEnabledAt: null },
      data: { twoFactorEnabledAt: new Date(), twoFactorLastStep: step },
    });
    if (count !== 1) throw new DomainError("TWO_FACTOR_NOT_STARTED", "Start the set-up again", 409);
    return replaceRecoveryCodes(tx, actor.userId);
  });
  auditAccount(actor.userId, "AUTH_TWO_FACTOR_ENABLE", actor);
  afterResponse(() => sendAccountNotice("twoFactorEnabled", { to: account.email, name: account.name, locale: actor.locale }));
  return codes;
};

export const disableTwoFactor = async (db: Db, actor: AccountActor, password: string): Promise<void> => {
  const account = await loadAccount(db, actor.userId);
  await requirePassword(account, password, "password");
  await db.$transaction([
    db.user.update({ where: { id: account.id }, data: TWO_FACTOR_OFF }),
    db.recoveryCode.deleteMany({ where: { userId: account.id } }),
  ]);
  auditAccount(account.id, "AUTH_TWO_FACTOR_DISABLE", actor);
  afterResponse(() => sendAccountNotice("twoFactorDisabled", { to: account.email, name: account.name, locale: actor.locale }));
};

/** Replaces the recovery codes; the previous ones stop working. */
export const renewRecoveryCodes = async (db: Db, actor: AccountActor, password: string): Promise<string[]> => {
  const account = await loadAccount(db, actor.userId);
  await requirePassword(account, password, "password");
  const codes = await db.$transaction(async (tx) => {
    // Serialises with turning two-factor off, so no codes are left behind.
    const { count } = await tx.user.updateMany({ where: { id: account.id, twoFactorEnabledAt: { not: null } }, data: { updatedAt: new Date() } });
    if (count !== 1) throw new DomainError("TWO_FACTOR_NOT_STARTED", "Two-factor is off", 409);
    return replaceRecoveryCodes(tx, account.id);
  });
  auditAccount(account.id, "AUTH_RECOVERY_CODES_RENEW", actor);
  return codes;
};

const matchStep = (account: { id: string; twoFactorSecret: string | null }, code: string): number | null => {
  if (!account.twoFactorSecret) return null;
  try {
    return matchTotp(decryptWorkspaceSecret(account.twoFactorSecret), code);
  } catch {
    // The encryption key was removed or replaced. Recovery codes still work.
    logger.error("A two-factor secret cannot be decrypted; check the encryption key and keyring", { userId: account.id });
    return null;
  }
};

/**
 * Checks and uses up a code from the authenticator app or a recovery code.
 * Both work once: the step of the last app code is remembered, and a recovery
 * code is deleted, each in one conditional write, so of two sign-ins with the
 * same code only one succeeds.
 */
export const spendSecondFactor = async (db: Db, account: { id: string; twoFactorSecret: string | null }, input: string): Promise<boolean> => {
  const code = input.replace(/\s/g, "");
  if (/^\d+$/.test(code)) {
    const step = matchStep(account, code);
    if (step === null) return false;
    const { count } = await db.user.updateMany({
      where: { id: account.id, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] },
      data: { twoFactorLastStep: step },
    });
    return count === 1;
  }
  const { count } = await db.recoveryCode.deleteMany({ where: { userId: account.id, codeHash: hashRecoveryCode(code) } });
  return count === 1;
};
