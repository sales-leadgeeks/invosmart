"use client";

import { TextField } from "@/components/ui/Field";
import { useTranslation } from "@/lib/i18n";

import { PasswordField } from "./PasswordField";

/** What the server asks for again before something that cannot be undone. */
export type Identity = { email: string; hasPassword: boolean };

type ConfirmIdentityFieldProps = Identity & { value: string; error?: string; onChange: (value: string) => void };

export function ConfirmIdentityField({ email, hasPassword, value, error, onChange }: ConfirmIdentityFieldProps) {
  const { t } = useTranslation();
  if (hasPassword) {
    return <PasswordField purpose="current" label={t("dataControls.password")} required value={value} error={error} onChange={(event) => onChange(event.target.value)} />;
  }
  return (
    <TextField label={t("dataControls.emailToConfirm", { email })} type="email" autoComplete="off" required value={value} error={error} onChange={(event) => onChange(event.target.value)} />
  );
}
