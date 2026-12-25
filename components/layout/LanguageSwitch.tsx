"use client";

import { LOCALES, useTranslation, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/cn";

/** Each language is named in itself, so a reader finds it whatever is shown now. */
const NAMES: Record<Locale, string> = { en: "English", id: "Indonesia" };

export function LanguageSwitch({ className }: { className?: string }) {
  const { locale, setLocale, t } = useTranslation();
  return (
    <div role="group" aria-label={t("common.language")} className={cn("flex text-sm", className)}>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={option === locale}
          onClick={() => void setLocale(option).catch(() => undefined)}
          className="min-h-8 rounded-md px-2 text-muted hover:text-text aria-pressed:font-medium aria-pressed:text-text"
        >
          {NAMES[option]}
        </button>
      ))}
    </div>
  );
}
