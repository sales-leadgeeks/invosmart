"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { AccountForm } from "@/components/auth/AccountForm";
import { AuthSheet } from "@/components/auth/AuthSheet";
import { ButtonLink } from "@/components/ui/Button";
import { apiRequest, ApiRequestError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** Confirms on a click, not on opening the page: mail scanners open every link. */
export function VerifyForm({ token, email }: { token: string; email: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [needsSession, setNeedsSession] = useState(false);

  if (needsSession) {
    return (
      <AuthSheet title={t("auth.verify.title")} description={t("errors.SIGN_IN_TO_CONFIRM")}>
        <ButtonLink href={`/auth/login?callbackUrl=${encodeURIComponent(`/auth/verify?token=${token}`)}`}>{t("auth.signIn.submit")}</ButtonLink>
      </AuthSheet>
    );
  }
  return (
    <AuthSheet title={t("auth.verify.title")} description={t("auth.verify.description", { email })}>
      <AccountForm
        fields={[]}
        submitLabel={t("auth.verify.submit")}
        validate={() => ({})}
        onSubmit={async () => {
          try {
            await apiRequest("/api/account/email/confirm", { method: "POST", body: { token } });
            // A page of its own: the token is used up, so this one would say so after a refresh.
            router.replace("/auth/verify?done=1");
          } catch (error) {
            if (error instanceof ApiRequestError && error.code === "SIGN_IN_TO_CONFIRM") setNeedsSession(true);
            else throw error;
          }
        }}
      >
        {() => null}
      </AccountForm>
    </AuthSheet>
  );
}
