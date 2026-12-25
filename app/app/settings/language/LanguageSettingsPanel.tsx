"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { RadioCards } from "@/components/ui/RadioCards";
import { Notice, Section, SectionBody } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { createTranslator, LOCALES, useTranslation } from "@/lib/i18n";

const OPTIONS = LOCALES.map((locale) => {
  const name = createTranslator(locale)(`settings.language.${locale}`);
  return { value: locale, label: <span lang={locale}>{name}</span> };
});

export function LanguageSettingsPanel() {
  const { locale, setLocale, t } = useTranslation();
  const { notify } = useToast();
  const [selected, setSelected] = useState(locale);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFailed(false);
    try {
      await setLocale(selected);
      notify({ title: createTranslator(selected)("settings.language.saved"), variant: "success" });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section className="max-w-3xl">
      <SectionBody>
        <form onSubmit={save} className="flex flex-col gap-10">
          <RadioCards legend={t("settings.language.legend")} name="language" value={selected} onChange={setSelected} options={OPTIONS} />
          {failed ? <Notice tone="danger">{t("settings.language.notSaved")}</Notice> : null}
          <Button type="submit" loading={saving} className="self-start">
            {t("settings.language.save")}
          </Button>
        </form>
      </SectionBody>
    </Section>
  );
}
