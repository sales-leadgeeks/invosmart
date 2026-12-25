"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { PasswordField } from "@/components/auth/PasswordField";
import { Leaves } from "@/components/motion/Leaves";
import { Button } from "@/components/ui/Button";
import { FormDialog } from "@/components/ui/FormDialog";
import { Badge, Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { passwordError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

import { RecoveryCodesDialog, ScanDialog, type Setup } from "./TwoFactorDialogs";

type TwoFactorSettingsProps = { enabledAt: string | null; codesLeft: number; available: boolean };

type Step = { kind: "password"; action: "setUp" | "renew" | "turnOff" } | { kind: "scan"; setup: Setup } | { kind: "codes"; codes: string[] };

export function TwoFactorSettings({ enabledAt, codesLeft, available }: TwoFactorSettingsProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);
  const close = () => setStep(null);

  const confirmed = {
    setUp: async (password: string) => {
      const setup = await apiRequest<Setup>("/api/account/two-factor", { method: "POST", body: { password } });
      setStep({ kind: "scan", setup });
    },
    renew: async (password: string) => {
      const { recoveryCodes } = await apiRequest<{ recoveryCodes: string[] }>("/api/account/two-factor/recovery-codes", { method: "POST", body: { password } });
      setStep({ kind: "codes", codes: recoveryCodes });
      router.refresh();
    },
    turnOff: async (password: string) => {
      await apiRequest("/api/account/two-factor", { method: "DELETE", body: { password } });
      close();
      notify({ title: t("account.twoFactor.turnedOff"), variant: "success" });
      router.refresh();
    },
  };
  const ask = (action: keyof typeof confirmed) => setStep({ kind: "password", action });

  return (
    <Section>
      <SectionHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {t("account.twoFactor.title")}
            <Badge tone={enabledAt ? "success" : "neutral"}>{t(enabledAt ? "account.twoFactor.on" : "account.twoFactor.off")}</Badge>
          </span>
        }
        description={t("account.twoFactor.description")}
      />
      <SectionBody className="flex flex-col items-start gap-4">
        {enabledAt ? (
          <>
            <div className="text-sm text-muted">
              <p>{t("account.twoFactor.since", { date: format.date(enabledAt) })}</p>
              <p>{t("account.twoFactor.codesLeft", { count: codesLeft })}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => ask("renew")}>
                {t("account.twoFactor.renew")}
              </Button>
              <Button variant="danger" onClick={() => ask("turnOff")}>
                {t("account.twoFactor.turnOff")}
              </Button>
            </div>
          </>
        ) : available ? (
          <Button variant="secondary" onClick={() => ask("setUp")}>{t("account.twoFactor.setUp")}</Button>
        ) : (
          <Notice tone="neutral">{t("account.twoFactor.notConfigured")}</Notice>
        )}
      </SectionBody>
      <Leaves>
        {step?.kind === "password" ? <PasswordDialog action={step.action} onClose={close} onConfirm={confirmed[step.action]} /> : null}
      </Leaves>
      <Leaves>
        {step?.kind === "scan" ? (
          <ScanDialog
            setup={step.setup}
            onClose={close}
            onEnabled={(codes) => {
              setStep({ kind: "codes", codes });
              router.refresh();
            }}
          />
        ) : null}
      </Leaves>
      <Leaves>
        {step?.kind === "codes" ? <RecoveryCodesDialog codes={step.codes} onClose={close} /> : null}
      </Leaves>
    </Section>
  );
}

const PASSWORD_TEXTS = {
  setUp: { title: "account.twoFactor.setUp", description: "account.twoFactor.passwordDescription", submit: "account.twoFactor.continue" },
  renew: { title: "account.twoFactor.renew", description: "account.twoFactor.renewDescription", submit: "account.twoFactor.continue" },
  turnOff: { title: "account.twoFactor.turnOff", description: "account.twoFactor.turnOffDescription", submit: "account.twoFactor.turnOff" },
} as const;

type PasswordDialogProps = {
  action: keyof typeof PASSWORD_TEXTS;
  onClose: () => void;
  /** Moves on to the next step itself. */
  onConfirm: (password: string) => Promise<void>;
};

function PasswordDialog({ action, onClose, onConfirm }: PasswordDialogProps) {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const texts = PASSWORD_TEXTS[action];
  return (
    <FormDialog
      open
      onClose={onClose}
      title={t(texts.title)}
      description={t(texts.description)}
      submitLabel={t(texts.submit)}
      tone={action === "turnOff" ? "danger" : "primary"}
      onSubmit={async () => {
        const invalid = passwordError(password, t);
        setError(invalid);
        if (!invalid) await onConfirm(password);
        return false;
      }}
    >
      <PasswordField
        label={t("account.currentPassword")}
        purpose="current"
        value={password}
        error={error}
        onChange={(event) => setPassword(event.target.value)}
      />
    </FormDialog>
  );
}
