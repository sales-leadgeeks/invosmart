"use client";

import { useEffect, useRef, useState } from "react";

import { AccountForm } from "@/components/auth/AccountForm";
import { AuthSheet } from "@/components/auth/AuthSheet";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { useTranslation } from "@/lib/i18n";

type CodeFormProps = {
  /** Resolves with the error to show, if any. */
  onSubmit: (code: string) => Promise<string | void>;
  onBack: () => void;
};

/** The second step of signing in: a code from the app, or a recovery code. */
export function CodeForm({ onSubmit, onBack }: CodeFormProps) {
  const { t } = useTranslation();
  const [recovery, setRecovery] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    container.current?.querySelector("input")?.focus();
  }, [recovery]);

  return (
    <div ref={container} className="flex flex-col gap-5">
      <AuthSheet title={t("auth.twoFactor.title")} description={t(recovery ? "auth.twoFactor.recoveryDescription" : "auth.twoFactor.description")}>
        <AccountForm
          // A new form, so a code typed for one kind is not sent as the other.
          key={String(recovery)}
          fields={["code"]}
          submitLabel={t("auth.signIn.submit")}
          validate={({ code }) => ({ code: code.trim() ? null : t("auth.twoFactor.required") })}
          onSubmit={({ code }) => onSubmit(code)}
        >
          {(errors) => (
            <TextField
              label={t(recovery ? "auth.twoFactor.recoveryCode" : "auth.twoFactor.code")}
              name="code"
              autoComplete={recovery ? "off" : "one-time-code"}
              inputMode={recovery ? "text" : "numeric"}
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
              controlClassName="font-mono tracking-widest"
              error={errors.code}
            />
          )}
        </AccountForm>
        <Button variant="ghost" size="sm" onClick={() => setRecovery(!recovery)}>
          {t(recovery ? "auth.twoFactor.useApp" : "auth.twoFactor.useRecovery")}
        </Button>
      </AuthSheet>
      <Button variant="ghost" size="sm" className="self-start" onClick={onBack}>
        {t("auth.backToSignIn")}
      </Button>
    </div>
  );
}
