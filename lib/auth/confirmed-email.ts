import type { Db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";
import { DomainError } from "@/lib/errors";

/**
 * Emailing clients needs a confirmed address: the only thing an unconfirmed
 * account cannot do. Otherwise anyone could register and send mail through us.
 * On a server without email nobody can confirm one, and nothing is sent either.
 */
export const assertMayEmailClients = async (db: Pick<Db, "user">, userId: string): Promise<void> => {
  if (!isEmailConfigured()) return;
  const user = await db.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
  if (!user?.emailVerifiedAt) throw new DomainError("EMAIL_NOT_VERIFIED", "Confirm your email address before you email clients", 403);
};
