"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { AccountForm } from "@/components/auth/AccountForm";
import { AuthCard, authLinkClass } from "@/components/auth/AuthCard";
import { PasswordField } from "@/components/auth/PasswordField";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { emailError, passwordError } from "@/lib/auth/validation";
import { useTranslation, type MessageKey } from "@/lib/i18n";
import { trackEvent } from "@/lib/telemetry";

const ERRORS: Record<string, MessageKey> = {
  CredentialsSignin: "auth.signInErrors.CredentialsSignin",
  GoogleEmailNotVerified: "auth.signInErrors.GoogleEmailNotVerified",
  GooglePasswordAccountExists: "auth.signInErrors.GooglePasswordAccountExists",
  AccessDenied: "auth.signInErrors.AccessDenied",
  OAuthCallback: "auth.signInErrors.OAuthCallback",
};

const errorKey = (code: string | null | undefined): MessageKey => ERRORS[code ?? ""] ?? "auth.signInErrors.Unavailable";

type LoginFormProps = {
  callbackPath: string;
  registerHref: string;
  /** Error code next-auth put in the address. */
  error?: string;
  notice: string | null;
  googleEnabled: boolean;
};

export function LoginForm({ callbackPath, registerHref, error, notice, googleEnabled }: LoginFormProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [connecting, setConnecting] = useState(false);

  const submit = async ({ email, password }: Record<"email" | "password", string>) => {
    const result = await signIn("credentials", { email, password, redirect: false, callbackUrl: callbackPath });
    if (!result?.ok) return t(errorKey(result?.error));
    trackEvent("login_success", { method: "credentials" });
    router.push(callbackPath);
    router.refresh();
  };

  return (
    <AuthCard
      title={t("auth.signIn.title")}
      footer={
        <>
          {t("auth.signIn.noAccount")}{" "}
          <Link href={registerHref} className={authLinkClass}>
            {t("auth.signIn.register")}
          </Link>
        </>
      }
    >
      {notice && !error ? <Notice tone="success">{notice}</Notice> : null}
      <AccountForm
        fields={["email", "password"]}
        submitLabel={t("auth.signIn.submit")}
        initialError={error ? t(errorKey(error)) : null}
        validate={({ email, password }) => ({ email: emailError(email, t), password: passwordError(password, t) })}
        onSubmit={submit}
      >
        {(errors) => (
          <>
            <TextField label={t("auth.email")} name="email" type="email" autoComplete="username" autoCapitalize="none" error={errors.email} />
            <div className="flex flex-col gap-2">
              <PasswordField name="password" purpose="current" error={errors.password} />
              <Link href="/auth/forgot" className={`self-start text-sm ${authLinkClass}`}>
                {t("auth.signIn.forgot")}
              </Link>
            </div>
          </>
        )}
      </AccountForm>
      {googleEnabled ? (
        <>
          <div className="flex items-center gap-3 text-xs text-muted" aria-hidden>
            <span className="h-px flex-1 bg-line" />
            {t("auth.signIn.or")}
            <span className="h-px flex-1 bg-line" />
          </div>
          <Button
            variant="secondary"
            loading={connecting}
            onClick={() => {
              setConnecting(true);
              void signIn("google", { callbackUrl: callbackPath }).catch(() => setConnecting(false));
            }}
          >
            {t("auth.signIn.google")}
          </Button>
        </>
      ) : null}
    </AuthCard>
  );
}
