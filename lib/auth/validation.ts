import type { Translate } from "@/lib/i18n/core";
import { EmailSchema, MIN_PASSWORD_LENGTH, NewPasswordSchema, PersonNameSchema } from "@/lib/schemas";

/** The schemas of lib/schemas.ts as messages for a form; null means the value is fine. */
export const nameError = (value: string, t: Translate) => (PersonNameSchema.safeParse(value).success ? null : t("auth.validation.name"));

export const emailError = (value: string, t: Translate) => (EmailSchema.safeParse(value).success ? null : t("auth.validation.email"));

export const passwordError = (value: string, t: Translate) => (value ? null : t("auth.validation.passwordRequired"));

export const newPasswordError = (value: string, t: Translate) => {
  if (NewPasswordSchema.safeParse(value).success) return null;
  return value.length < MIN_PASSWORD_LENGTH
    ? t("auth.validation.passwordShort", { min: MIN_PASSWORD_LENGTH })
    : t("auth.validation.passwordLong");
};
