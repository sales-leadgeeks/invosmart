import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/Section";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { getI18n } from "@/lib/i18n/server";

import { ThemeSettingsPanel } from "./ThemeSettingsPanel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.theme") };
}

export default async function ThemeSettingsPage() {
  const { t } = await getI18n();
  return (
    <>
      <PageHeader title={t("nav.theme")} description={t("theme.description")} />
      <ThemeSettingsPanel aiAvailable={isAiConfigured()} />
    </>
  );
}
