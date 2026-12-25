"use client";

import { useState, type ReactNode } from "react";

import { AccountForm } from "@/components/auth/AccountForm";
import { AuthSheet } from "@/components/auth/AuthSheet";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { apiRequest } from "@/lib/api/client";
import { emailError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

export function ForgotForm({ footer }: { footer: ReactNode }) {
  const { t } = useTranslation();
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <div role="status" className="flex flex-col gap-5">
        <AuthSheet title={t("auth.forgot.sentTitle")} description={t("auth.forgot.sent", { email: sentTo })} footer={footer}>
          <Button variant="secondary" onClick={() => setSentTo(null)}>
            {t("auth.forgot.again")}
          </Button>
        </AuthSheet>
      </div>
    );
  }
  return (
    <AuthSheet title={t("auth.forgot.title")} description={t("auth.forgot.description")} footer={footer}>
      <AccountForm
        fields={["email"]}
        submitLabel={t("auth.forgot.submit")}
        validate={({ email }) => ({ email: emailError(email, t) })}
        onSubmit={async ({ email }) => {
          await apiRequest("/api/account/password/forgot", { method: "POST", body: { email } });
          setSentTo(email.trim());
        }}
      >
        {(errors) => <TextField label={t("auth.email")} name="email" type="email" autoComplete="username" autoCapitalize="none" error={errors.email} />}
      </AccountForm>
    </AuthSheet>
  );
}
