import type { Metadata } from "next";

import { ImportWizard } from "@/components/import/ImportWizard";
import { Notice, PageHeader } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";
import { fieldOptions, INVOICE_FIELDS } from "@/lib/import/fields";
import { loadAppPage } from "@/lib/invoices/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("imports.invoices.title") };
}

export default async function ImportInvoicesPage() {
  const { t, settings, can } = await loadAppPage();
  return (
    <>
      <PageHeader title={t("imports.invoices.title")} description={t("imports.invoices.description")} />
      {can("write") ? (
        <ImportWizard kind="invoices" fields={fieldOptions(INVOICE_FIELDS)} taxInclusive={settings.taxInclusive} />
      ) : (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      )}
    </>
  );
}
