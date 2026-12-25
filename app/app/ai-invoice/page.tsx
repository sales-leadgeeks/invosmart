import type { Metadata } from "next";

import { Notice, PageHeader } from "@/components/ui/Section";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { InvoiceComposer } from "./InvoiceComposer";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.aiGenerator") };
}

export default async function AiInvoicePage() {
  const { t, settings, can } = await loadAppPage();
  return (
    <>
      <PageHeader title={t("nav.aiGenerator")} description={t("ai.composerDescription")} />
      {!can("write") ? (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      ) : isAiConfigured() ? (
        <InvoiceComposer defaults={settings} />
      ) : (
        <Notice tone="warning">{t("errors.AI_NOT_CONFIGURED")}</Notice>
      )}
    </>
  );
}
