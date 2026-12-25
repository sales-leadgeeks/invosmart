"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { TextField } from "@/components/ui/Field";
import { useTranslation } from "@/lib/i18n";
import { MIN_PASSWORD_LENGTH } from "@/lib/schemas";

type PasswordFieldProps = Omit<ComponentProps<typeof TextField>, "type" | "label" | "controlClassName" | "autoComplete"> & {
  label?: string;
  /** Tells password managers whether to fill in a password or to suggest and save one. */
  purpose: "current" | "new";
};

export function PasswordField({ label, purpose, ...rest }: PasswordFieldProps) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <TextField
        label={label ?? t("auth.password")}
        hint={purpose === "new" ? t("auth.passwordHint", { min: MIN_PASSWORD_LENGTH }) : undefined}
        {...rest}
        type={visible ? "text" : "password"}
        autoComplete={purpose === "new" ? "new-password" : "current-password"}
        autoCapitalize="none"
        spellCheck={false}
        controlClassName="pr-11"
      />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={t(visible ? "auth.hidePassword" : "auth.showPassword")}
        className="absolute right-1.5 top-1.5 flex size-10 items-center justify-center rounded-sm text-muted hover:bg-overlay/10"
      >
        <Icon className="size-4" aria-hidden />
      </button>
    </div>
  );
}
