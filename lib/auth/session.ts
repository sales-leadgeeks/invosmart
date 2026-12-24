import type { JWT } from "next-auth/jwt";

import { db } from "@/lib/db";

/**
 * Session tokens are signed and self-contained, so the server compares each one
 * with the account on every read: a token from before a password change or
 * "sign out everywhere" stops working with the next request. It also brings the
 * name and address in the session up to date.
 *
 * `active: false` means the request is not signed in. A revoked token is
 * emptied for good; when the database does not answer, the token is kept, so a
 * short outage does not sign everyone out.
 */
export const refreshToken = async (token: JWT): Promise<JWT> => {
  if (!token.sub) return { active: false };
  try {
    const account = await db.user.findUnique({
      where: { id: token.sub },
      select: { name: true, email: true, emailVerifiedAt: true, sessionVersion: true },
    });
    // Tokens from before session versions existed carry none and count as 0.
    if (!account || account.sessionVersion !== (token.sessionVersion ?? 0)) return { active: false };
    return { ...token, active: true, name: account.name, email: account.email, emailVerified: account.emailVerifiedAt !== null };
  } catch (error) {
    console.error("[auth] Could not check the session", error instanceof Error ? error.name : typeof error);
    return { ...token, active: false };
  }
};
