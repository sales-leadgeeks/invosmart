import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";

import { LanguageSettingsPanel } from "./LanguageSettingsPanel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.language") };
}

export default async function LanguageSettingsPage() {
  const { t } = await getI18n();
  return (
    <>
      <PageHeader title={t("nav.language")} description={t("settings.language.description")} />
      <LanguageSettingsPanel />
    </>
  );
}
