"use client";

import { signOut } from "next-auth/react";

import { AccountForm } from "@/components/auth/AccountForm";
import { PasswordField } from "@/components/auth/PasswordField";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { apiRequest } from "@/lib/api/client";
import { newPasswordError, passwordError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

export function PasswordSettings({ hasPassword, email }: { hasPassword: boolean; email: string }) {
  const { t } = useTranslation();
  if (!hasPassword) {
    return (
      <Card>
        <CardHeader title={t("account.password")} />
        <CardBody className="text-sm text-muted">{t("account.googlePassword")}</CardBody>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader title={t("account.password")} description={t("account.passwordDescription")} />
      <CardBody>
        <AccountForm
          fields={["currentPassword", "newPassword"]}
          submitLabel={t("account.changePassword")}
          submitClassName="self-start"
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
      </CardBody>
    </Card>
  );
}
