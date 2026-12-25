import type { Metadata } from "next";

import { ClientForm } from "@/components/clients/ClientForm";
import { Notice, PageHeader } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("clients.new") };
}

export default async function NewClientPage() {
  const { t, settings, can } = await loadAppPage();
  return (
    <>
      <PageHeader title={t("clients.new")} />
      {can("write") ? (
        <ClientForm initial={{ currency: settings.defaultCurrency }} />
      ) : (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      )}
    </>
  );
}
