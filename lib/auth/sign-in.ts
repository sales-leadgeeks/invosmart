import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db } from "@/lib/db";
import { verify } from "@/lib/hash";
import { LoginSchema } from "@/lib/schemas";

import { knownDevice, rememberDevice } from "./known-device";
import { clearLoginAttempts, countCodeAttempt, countLoginAttempt } from "./login-throttle";
import { spendSecondFactor } from "./two-factor";

/** Why signing in failed. next-auth puts the message in its answer, so it is only ever one of these codes. */
export type SignInFailure = "CredentialsSignin" | "TooManyAttempts" | "TwoFactorRequired" | "TwoFactorInvalid" | "Unavailable";

class SignInError extends Error {
  constructor(readonly code: SignInFailure) {
    super(code);
    this.name = "SignInError";
  }
}

export type SignedInUser = { id: string; email: string; name: string | undefined; sessionVersion: number };

const signIn = async (db: Db, input: unknown, ipAddress: string | null): Promise<SignedInUser> => {
  const refuse = (code: SignInFailure, reason: string, email: unknown, userId?: string) => {
    void logAuditEvent({
      userId,
      action: AuditAction.AUTH_LOGIN_FAILURE,
      entity: AuditEntity.AUTH,
      details: { reason, email: typeof email === "string" ? email : null },
      ipAddress,
    });
    return new SignInError(code);
  };

  const parsed = LoginSchema.safeParse(input);
  if (!parsed.success) throw refuse("CredentialsSignin", "invalid_input", (input as { email?: unknown } | undefined)?.email);
  const { email, password, code } = parsed.data;

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true, password: true, sessionVersion: true, twoFactorSecret: true, twoFactorEnabledAt: true },
  });
  const attempt = { email, address: ipAddress, device: await knownDevice(user) };
  const verdict = await countLoginAttempt(attempt);
  // One entry per window: writing one for every blocked guess would let an attacker fill the log.
  if (verdict === "first-refusal") throw refuse("TooManyAttempts", "too_many_attempts", email, user?.id);
  if (verdict === "refused") throw new SignInError("TooManyAttempts");

  if (!(await verify(password, user?.password)) || !user) {
    throw refuse("CredentialsSignin", user?.password ? "invalid_password" : "user_not_found", email, user?.id);
  }
  if (user.twoFactorEnabledAt) {
    if (!code) throw new SignInError("TwoFactorRequired");
    if ((await countCodeAttempt(attempt)) !== "allowed") throw refuse("TooManyAttempts", "too_many_codes", email, user.id);
    if (!(await spendSecondFactor(db, user, code))) throw refuse("TwoFactorInvalid", "invalid_code", email, user.id);
  }

  await clearLoginAttempts(attempt);
  await rememberDevice(user);
  return { id: user.id, email: user.email, name: user.name ?? undefined, sessionVersion: user.sessionVersion };
};

/** Password sign-in, with a second factor when the account has one. Throws a `SignInFailure` code and nothing else. */
export const signInWithPassword = async (db: Db, input: unknown, ipAddress: string | null): Promise<SignedInUser> => {
  try {
    return await signIn(db, input, ipAddress);
  } catch (error) {
    if (error instanceof SignInError) throw error;
    console.error("[auth] Sign-in failed", error instanceof Error ? error.name : typeof error);
    throw new SignInError("Unavailable");
  }
};
