import type { Metadata } from "next";

import { Notice, PageHeader } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { BrandingForm } from "./BrandingForm";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.branding") };
}

export default async function BrandingSettingsPage() {
  const { t, settings, can } = await loadAppPage();
  return (
    <>
      <PageHeader title={t("nav.branding")} description={t("branding.description", { name: settings.name })} />
      {can("manage_workspace") ? <BrandingForm settings={settings} /> : <Notice tone="warning">{t("workspaceSettings.noAccess")}</Notice>}
    </>
  );
}
