import type { Metadata } from "next";

import { ImportWizard } from "@/components/import/ImportWizard";
import { Notice, PageHeader } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";
import { CLIENT_FIELDS, fieldOptions } from "@/lib/import/fields";
import { loadAppPage } from "@/lib/invoices/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("imports.clients.title") };
}

export default async function ImportClientsPage() {
  const { t, can } = await loadAppPage();
  return (
    <>
      <PageHeader title={t("imports.clients.title")} description={t("imports.clients.description")} />
      {can("write") ? <ImportWizard kind="clients" fields={fieldOptions(CLIENT_FIELDS)} /> : <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>}
    </>
  );
}
