import { createHash, randomBytes } from "node:crypto";

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** The database keeps this, not the token. A random token needs no slow password hash. */
export const hashInvitationToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");

/** `token` goes into the link and nowhere else. */
export const createInvitationToken = (now = new Date()) => {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInvitationToken(token), expiresAt: new Date(now.getTime() + LIFETIME_MS) };
};
