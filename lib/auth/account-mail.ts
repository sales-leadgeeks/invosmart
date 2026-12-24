import { randomUUID } from "node:crypto";

import type { AccountTokenPurpose } from "@prisma/client";

import { appUrl } from "@/lib/app-url";
import type { Db } from "@/lib/db";
import { buildAccountEmail, type AccountEmailInput } from "@/lib/email/account-email";
import { isEmailConfigured, sendEmail } from "@/lib/email/send";
import { DomainError } from "@/lib/errors";
import type { Locale } from "@/lib/i18n/core";
import { logger } from "@/lib/logger";
import { countRequest, isOverLimit } from "@/lib/request-counter";

import { hashEmail } from "./login-throttle";
import { issueToken, TOKEN_LIFETIME_HOURS } from "./tokens";

const EMAILS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

const LINKS = {
  CONFIRM_EMAIL: { kind: "confirm", path: "/auth/verify" },
  RESET_PASSWORD: { kind: "reset", path: "/auth/reset" },
} as const satisfies Record<AccountTokenPurpose, { kind: AccountEmailInput["kind"]; path: string }>;

export const requireEmailConfigured = () => {
  if (!isEmailConfigured()) throw new DomainError("ACCOUNT_EMAIL_NOT_CONFIGURED", "Email is not configured on this server", 503);
};

type Recipient = { to: string; name: string | null; locale: Locale };

/**
 * Sends one email about an account and throws when it was not accepted. A
 * person cannot get more than a few an hour, however often someone asks.
 */
const deliver = async ({ to, ...recipient }: Recipient, content: Pick<AccountEmailInput, "kind" | "url" | "hours" | "newEmail">) => {
  const { subject, html, text } = buildAccountEmail({ ...recipient, ...content });
  const result = await sendEmail({ to, subject, html, text, idempotencyKey: `account-${content.kind}-${randomUUID()}` });
  if (result.ok) return;
  logger.error("Account email was not accepted", { kind: content.kind, code: result.code, statusCode: result.statusCode });
  if (result.code === "not_configured") requireEmailConfigured();
  throw new DomainError("EMAIL_UNAVAILABLE", "The email could not be sent", 503);
};

const assertMailAllowed = async (kind: string, to: string) => {
  const count = await countRequest(`account-mail:${kind}:${hashEmail(to)}`, EMAILS_PER_HOUR, HOUR_MS);
  if (isOverLimit(count)) throw new DomainError("TOO_MANY_EMAILS", "Too many emails were sent to this address", 429);
};

/** Emails a single-use link to `email`, which may differ from the account's address when that is being changed. */
export const sendAccountLink = async (
  db: Db,
  user: { id: string; name: string | null },
  purpose: AccountTokenPurpose,
  email: string,
  locale: Locale,
): Promise<void> => {
  const { kind, path } = LINKS[purpose];
  await assertMailAllowed(kind, email);
  const token = await issueToken(db, { userId: user.id, purpose, email });
  // Whoever registers picks the name and the address, so the name could carry a
  // message of theirs to a stranger until the address is proven.
  const name = purpose === "CONFIRM_EMAIL" ? null : user.name;
  await deliver({ to: email, name, locale }, { kind, url: appUrl(`${path}?token=${token}`), hours: TOKEN_LIFETIME_HOURS[purpose] });
};

const NOTICE_PATHS = {
  signInWithGoogle: "/auth/login",
  accountExists: "/auth/login",
  passwordChanged: "/auth/forgot",
  emailChanged: "/auth/login",
  twoFactorEnabled: "/auth/forgot",
  twoFactorDisabled: "/auth/forgot",
  accountDeleted: "/",
} as const;

/** Tells the owner of an account that something happened. Does nothing without email. */
export const sendAccountNotice = async (kind: keyof typeof NOTICE_PATHS, recipient: Recipient, newEmail?: string): Promise<void> => {
  if (!isEmailConfigured()) return;
  await assertMailAllowed(kind, recipient.to);
  await deliver(recipient, { kind, url: appUrl(NOTICE_PATHS[kind]), newEmail });
};
