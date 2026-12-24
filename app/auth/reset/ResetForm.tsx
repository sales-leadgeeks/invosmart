"use client";

import { signOut } from "next-auth/react";

import { AccountForm } from "@/components/auth/AccountForm";
import { AuthCard } from "@/components/auth/AuthCard";
import { PasswordField } from "@/components/auth/PasswordField";
import { apiRequest } from "@/lib/api/client";
import { newPasswordError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

export function ResetForm({ token, email }: { token: string; email: string }) {
  const { t } = useTranslation();
  return (
    <AuthCard title={t("auth.reset.title")} description={t("auth.reset.description")}>
      <AccountForm
        fields={["password"]}
        submitLabel={t("auth.reset.submit")}
        validate={({ password }) => ({ password: newPasswordError(password, t) })}
        onSubmit={async ({ password }) => {
          await apiRequest("/api/account/password/reset", { method: "POST", body: { token, password } });
          await signOut({ callbackUrl: "/auth/login?notice=password-changed" });
        }}
      >
        {(errors) => (
          <>
            {/* Tells password managers which account the new password is for. */}
            <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
            <PasswordField label={t("auth.newPassword")} name="password" purpose="new" error={errors.password} />
          </>
        )}
      </AccountForm>
    </AuthCard>
  );
}
