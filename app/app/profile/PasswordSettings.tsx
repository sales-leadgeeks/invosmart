"use client";

import { signOut } from "next-auth/react";

import { AccountForm } from "@/components/auth/AccountForm";
import { PasswordField } from "@/components/auth/PasswordField";
import { Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { apiRequest } from "@/lib/api/client";
import { newPasswordError, passwordError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

export function PasswordSettings({ hasPassword, email }: { hasPassword: boolean; email: string }) {
  const { t } = useTranslation();
  if (!hasPassword) {
    return (
      <Section>
        <SectionHeader title={t("account.password")} />
        <SectionBody className="text-sm text-muted">{t("account.googlePassword")}</SectionBody>
      </Section>
    );
  }
  return (
    <Section>
      <SectionHeader title={t("account.password")} description={t("account.passwordDescription")} />
      <SectionBody>
        <AccountForm
          fields={["currentPassword", "newPassword"]}
          submitLabel={t("account.changePassword")}
          submitClassName="self-start"
          submitVariant="secondary"
          validate={(values) => ({ currentPassword: passwordError(values.currentPassword, t), newPassword: newPasswordError(values.newPassword, t) })}
          onSubmit={async (values) => {
            await apiRequest("/api/account/password", { method: "PUT", body: values });
            await signOut({ callbackUrl: "/auth/login?notice=password-changed" });
          }}
        >
          {(errors) => (
            <>
              {/* Tells password managers which account this is. */}
              <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
              <PasswordField label={t("account.currentPassword")} name="currentPassword" purpose="current" error={errors.currentPassword} />
              <PasswordField label={t("auth.newPassword")} name="newPassword" purpose="new" error={errors.newPassword} />
            </>
          )}
        </AccountForm>
      </SectionBody>
    </Section>
  );
}
