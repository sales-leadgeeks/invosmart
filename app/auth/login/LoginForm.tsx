"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { AccountForm } from "@/components/auth/AccountForm";
import { AuthSheet, authLinkClass } from "@/components/auth/AuthSheet";
import { PasswordField } from "@/components/auth/PasswordField";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Section";
import { useOpenPage } from "@/hooks/useOpenPage";
import { emailError, passwordError } from "@/lib/auth/validation";
import { useTranslation, type MessageKey } from "@/lib/i18n";
import { trackEvent } from "@/lib/telemetry";

import { CodeForm } from "./CodeForm";

const ERRORS: Record<string, MessageKey> = {
  CredentialsSignin: "auth.signInErrors.CredentialsSignin",
  TooManyAttempts: "auth.signInErrors.TooManyAttempts",
  TwoFactorInvalid: "auth.signInErrors.TwoFactorInvalid",
  GoogleEmailNotVerified: "auth.signInErrors.GoogleEmailNotVerified",
  GooglePasswordAccountExists: "auth.signInErrors.GooglePasswordAccountExists",
  RegistrationClosed: "auth.signInErrors.RegistrationClosed",
  AccessDenied: "auth.signInErrors.AccessDenied",
  OAuthCallback: "auth.signInErrors.OAuthCallback",
};

const errorKey = (code: string | null | undefined): MessageKey => ERRORS[code ?? ""] ?? "auth.signInErrors.Unavailable";

type LoginFormProps = {
  callbackPath: string;
  /** Null when a new account needs an invitation. */
  registerHref: string | null;
  /** Error code next-auth put in the address. */
  error?: string;
  notice: string | null;
  googleEnabled: boolean;
};

type Credentials = { email: string; password: string };

export function LoginForm({ callbackPath, registerHref, error, notice, googleEnabled }: LoginFormProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const openPage = useOpenPage();
  const [connecting, setConnecting] = useState(false);
  /** Set once the password was right and the account asks for a code. */
  const [waitingForCode, setWaitingForCode] = useState<Credentials | null>(null);

  const submit = async (credentials: Credentials & { code?: string }) => {
    const result = await signIn("credentials", { ...credentials, redirect: false, callbackUrl: callbackPath });
    if (result?.ok) {
      trackEvent("login_success", { method: "credentials" });
      openPage(callbackPath);
      router.refresh();
      return;
    }
    if (result?.error !== "TwoFactorRequired") return t(errorKey(result?.error));
    setWaitingForCode(credentials);
  };

  if (waitingForCode) return <CodeForm onSubmit={(code) => submit({ ...waitingForCode, code })} onBack={() => setWaitingForCode(null)} />;

  return (
    <AuthSheet
      title={t("auth.signIn.title")}
      footer={
        registerHref ? (
          <>
            {t("auth.signIn.noAccount")}{" "}
            <Link href={registerHref} className={authLinkClass}>
              {t("auth.signIn.register")}
            </Link>
          </>
        ) : (
          t("auth.signIn.byInvitation")
        )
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
          <div className="flex items-center gap-3 type-label" aria-hidden>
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
    </AuthSheet>
  );
}
