"use client";

import { Languages } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { useTranslation } from "@/lib/i18n";

export function LanguageSwitch() {
  const { locale, setLocale, t } = useTranslation();
  const other = locale === "id" ? "en" : "id";
  return (
    <Button variant="ghost" size="sm" lang={other} icon={<Languages className="size-4" aria-hidden />} onClick={() => void setLocale(other)}>
      {t("auth.switchLanguage")}
    </Button>
  );
}
