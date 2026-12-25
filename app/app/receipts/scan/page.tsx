import type { Metadata } from "next";

import { ButtonLink } from "@/components/ui/Button";
import { Notice, PageHeader } from "@/components/ui/Section";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { db } from "@/lib/db";
import { categoryOptions, listCategories } from "@/lib/expenses/categories";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { ReceiptScan } from "./ReceiptScan";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("receipts.scan.title") };
}

export default async function ScanReceiptPage() {
  const { t, settings, organizationId, can } = await loadAppPage();
  return (
    <>
      <PageHeader title={t("receipts.scan.title")} description={t("receipts.scan.description")} />
      {!can("write") ? (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      ) : isAiConfigured() ? (
        <ReceiptScan defaults={settings} categories={categoryOptions(await listCategories(db, organizationId), t)} />
      ) : (
        <Notice
          tone="warning"
          action={
            <ButtonLink href="/app/expenses/new" variant="secondary" size="sm">
              {t("expenses.new")}
            </ButtonLink>
          }
        >
          {t("errors.AI_NOT_CONFIGURED")}
        </Notice>
      )}
    </>
  );
}
