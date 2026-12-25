"use client";

import { Button } from "@/components/ui/Button";
import { useTranslation } from "@/lib/i18n";

export function LanguageSwitch() {
  const { locale, setLocale, t } = useTranslation();
  const other = locale === "id" ? "en" : "id";
  return (
    <Button variant="ghost" size="sm" lang={other} onClick={() => void setLocale(other)}>
      {t("auth.switchLanguage")}
    </Button>
  );
}
