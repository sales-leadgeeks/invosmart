import { createTranslator, type Locale } from "@/lib/i18n/core";

import { renderEmail, type EmailBlock, type RenderedEmail } from "./template";

/**
 * Emails about the account itself:
 * - confirm: open the link to prove the address is yours
 * - reset: open the link to choose a new password
 * - signInWithGoogle: a reset was asked for an account without a password
 * - accountExists: someone registered with, or changed to, an address that has an account
 * - passwordChanged, emailChanged, twoFactorEnabled, twoFactorDisabled, accountDeleted: tells the owner what happened
 */
export type AccountEmailKind =
  | "confirm"
  | "reset"
  | "signInWithGoogle"
  | "accountExists"
  | "passwordChanged"
  | "emailChanged"
  | "twoFactorEnabled"
  | "twoFactorDisabled"
  | "accountDeleted";

export type AccountEmailInput = {
  kind: AccountEmailKind;
  locale: Locale;
  name: string | null;
  /** Where the button leads. */
  url: string;
  /** Lifetime of the link in hours, for emails that carry one. */
  hours?: number;
  /** The new address, for emailChanged. */
  newEmail?: string;
};

export type AccountEmail = RenderedEmail & { subject: string };

export const buildAccountEmail = ({ kind, locale, name, url, hours, newEmail }: AccountEmailInput): AccountEmail => {
  const t = createTranslator(locale);
  const subject = t(`accountEmail.${kind}.subject`);
  const blocks: EmailBlock[] = [
    { kind: "text", text: name ? t("email.greeting", { name }) : t("accountEmail.greeting") },
    { kind: "text", text: t(`accountEmail.${kind}.body`, newEmail ? { email: newEmail } : undefined) },
    { kind: "button", label: t(`accountEmail.${kind}.button`), url },
  ];
  if (hours) blocks.push({ kind: "text", muted: true, text: t("accountEmail.expires", { hours }) });
  blocks.push({ kind: "text", muted: true, text: t(`accountEmail.${kind}.notYou`) });
  return {
    subject,
    ...renderEmail({ lang: locale, preview: t(`accountEmail.${kind}.body`, newEmail ? { email: newEmail } : undefined), heading: subject, blocks, footer: t("accountEmail.footer") }),
  };
};
