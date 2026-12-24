import { createHash, randomBytes } from "node:crypto";

import type { AccountTokenPurpose } from "@prisma/client";

import type { DbTx } from "@/lib/db";
import { DomainError } from "@/lib/errors";

const HOUR_MS = 60 * 60 * 1000;

export const TOKEN_LIFETIME_HOURS: Record<AccountTokenPurpose, number> = { CONFIRM_EMAIL: 24, RESET_PASSWORD: 1 };

/** Tokens are 256 random bits, so a fast unsalted hash is enough to store them. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

type TokenDb = Pick<DbTx, "accountToken">;

/**
 * Creates a token for a link to `email`. Earlier links stay valid until they
 * expire: whoever asks for new ones must not be able to break the link that
 * the owner is about to open.
 */
export const issueToken = async (db: TokenDb, input: { userId: string; purpose: AccountTokenPurpose; email: string }): Promise<string> => {
  const token = randomBytes(32).toString("base64url");
  await db.accountToken.deleteMany({ where: { userId: input.userId, expiresAt: { lt: new Date() } } });
  await db.accountToken.create({
    data: { ...input, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + TOKEN_LIFETIME_HOURS[input.purpose] * HOUR_MS) },
  });
  return token;
};

/** The link behind a token that can still be used, or null. Opening a page must not use it up. */
export const findToken = (db: TokenDb, token: string, purpose: AccountTokenPurpose) =>
  db.accountToken.findFirst({
    where: { tokenHash: hashToken(token), purpose, expiresAt: { gt: new Date() } },
    select: { id: true, userId: true, email: true },
  });

export const linkExpiredError = () => new DomainError("LINK_EXPIRED", "This link has expired or was already used", 410);

/** Uses a token up. Deleting is the claim: of two concurrent uses only one deletes the row. */
export const useUpToken = async (tx: TokenDb, token: string, purpose: AccountTokenPurpose) => {
  const found = await findToken(tx, token, purpose);
  const claimed = found ? await tx.accountToken.deleteMany({ where: { id: found.id } }) : { count: 0 };
  if (!found || claimed.count !== 1) throw linkExpiredError();
  return found;
};
