import type { Metadata } from "next";

import { Notice, PageHeader } from "@/components/ui/Card";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { ReceiptScan } from "./ReceiptScan";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("receipts.scan.title") };
}

export default async function ScanReceiptPage() {
  const { t, settings, can } = await loadAppPage();
  return (
    <>
      <PageHeader title={t("receipts.scan.title")} description={t("receipts.scan.description")} />
      {!can("write") ? (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      ) : isAiConfigured() ? (
        <ReceiptScan defaults={settings} />
      ) : (
        <Notice tone="warning">{t("errors.AI_NOT_CONFIGURED")}</Notice>
      )}
    </>
  );
}
