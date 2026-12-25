"use client";

import Link from "next/link";

import { AccountForm } from "@/components/auth/AccountForm";
import { AuthSheet, authLinkClass } from "@/components/auth/AuthSheet";
import { PasswordField } from "@/components/auth/PasswordField";
import { TextField } from "@/components/ui/Field";
import { useOpenPage } from "@/hooks/useOpenPage";
import { apiRequest } from "@/lib/api/client";
import { emailError, nameError, newPasswordError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

type RegisterFormProps = { callbackPath: string | null; /** Token of the invitation the person came with. */ invitation: string | null };

export function RegisterForm({ callbackPath, invitation }: RegisterFormProps) {
  const { t } = useTranslation();
  const openPage = useOpenPage();
  const signInHref = (params: Record<string, string>) => {
    const query = new URLSearchParams({ ...params, ...(callbackPath ? { callbackUrl: callbackPath } : {}) }).toString();
    return query ? `/auth/login?${query}` : "/auth/login";
  };
  return (
    <AuthSheet
      title={t("auth.register.title")}
      footer={
        <>
          {t("auth.register.haveAccount")}{" "}
          <Link href={signInHref({})} className={authLinkClass}>
            {t("auth.register.signIn")}
          </Link>
        </>
      }
    >
      <AccountForm
        fields={["name", "email", "password"]}
        submitLabel={t("auth.register.submit")}
        validate={({ name, email, password }) => ({ name: nameError(name, t), email: emailError(email, t), password: newPasswordError(password, t) })}
        onSubmit={async (values) => {
          await apiRequest("/api/auth/register", { method: "POST", body: { ...values, ...(invitation ? { invitation } : {}) } });
          openPage(signInHref({ registered: "1" }));
        }}
      >
        {(errors) => (
          <>
            <TextField label={t("auth.register.name")} name="name" autoComplete="name" maxLength={100} error={errors.name} />
            <TextField label={t("auth.email")} name="email" type="email" autoComplete="username" autoCapitalize="none" maxLength={320} error={errors.email} />
            <PasswordField name="password" purpose="new" error={errors.password} />
          </>
        )}
      </AccountForm>
    </AuthSheet>
  );
}
