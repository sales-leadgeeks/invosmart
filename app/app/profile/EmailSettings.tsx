"use client";

import { useState } from "react";

import { PasswordField } from "@/components/auth/PasswordField";
import { useConfirmationLink } from "@/components/auth/useConfirmationLink";
import { Leaves } from "@/components/motion/Leaves";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { Badge, Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { emailError, passwordError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

type EmailSettingsProps = { email: string; verified: boolean; hasPassword: boolean; emailConfigured: boolean };

export function EmailSettings({ email, verified, hasPassword, emailConfigured }: EmailSettingsProps) {
  const { t } = useTranslation();
  const confirmation = useConfirmationLink(email);
  const [changing, setChanging] = useState(false);
  return (
    <Section sunk>
      <SectionHeader title={t("account.email")} />
      <SectionBody className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="min-w-0 break-all font-medium">{email}</p>
          {emailConfigured || verified ? (
            <Badge tone={verified ? "success" : "warning"}>{t(verified ? "account.confirmed" : "account.unconfirmed")}</Badge>
          ) : null}
        </div>
        {emailConfigured ? null : <Notice tone="neutral">{t("account.emailOff")}</Notice>}
        {emailConfigured && !verified ? <p className="text-sm text-muted">{t("account.unconfirmedHint")}</p> : null}
        {hasPassword ? null : <p className="text-sm text-muted">{t("account.googleEmail")}</p>}
        {emailConfigured && hasPassword ? (
          <div className="flex flex-wrap gap-2">
            {verified ? null : (
              <Button loading={confirmation.sending} onClick={() => void confirmation.send()}>
                {t("account.sendLink")}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setChanging(true)}>
              {t("account.changeEmail")}
            </Button>
          </div>
        ) : null}
      </SectionBody>
      <Leaves>
        {changing ? <ChangeEmailDialog onClose={() => setChanging(false)} /> : null}
      </Leaves>
    </Section>
  );
}

function ChangeEmailDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null }>({});
  return (
    <FormDialog
      open
      onClose={onClose}
      title={t("account.changeEmail")}
      description={t("account.changeEmailDescription")}
      submitLabel={t("account.changeEmailSubmit")}
      onSubmit={async () => {
        const invalid = { email: emailError(email, t), password: passwordError(password, t) };
        setErrors(invalid);
        if (invalid.email || invalid.password) return false;
        await apiRequest("/api/account/email", { method: "PUT", body: { email, password } });
        notify({ title: t("account.linkSent", { email: email.trim() }), variant: "success" });
      }}
    >
      <TextField
        label={t("account.newEmail")}
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        maxLength={320}
        value={email}
        error={errors.email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <PasswordField
        label={t("account.currentPassword")}
        purpose="current"
        value={password}
        error={errors.password}
        onChange={(event) => setPassword(event.target.value)}
      />
    </FormDialog>
  );
}
