import { errorResponse } from "@/lib/api/workspace-route";
import type { Db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";

/**
 * Emailing clients needs a confirmed address: the only thing an unconfirmed
 * account cannot do. Otherwise anyone could register and send mail through us.
 * On a server without email nobody can confirm one, and nothing is sent either.
 */
export const mayEmailClients = async (db: Pick<Db, "user">, userId: string): Promise<boolean> => {
  if (!isEmailConfigured()) return true;
  const user = await db.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
  return Boolean(user?.emailVerifiedAt);
};

export const emailNotConfirmed = () => errorResponse("Confirm your email address before you email clients", "EMAIL_NOT_VERIFIED", 403);
