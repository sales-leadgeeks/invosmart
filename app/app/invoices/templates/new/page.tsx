import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { TemplateEditor } from "../TemplateEditor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("templates.new") };
}

export default async function NewTemplatePage() {
  const { t, settings, can } = await loadAppPage();
  if (!can("write")) redirect("/app/invoices/templates");
  return (
    <>
      <PageHeader title={t("templates.new")} />
      <TemplateEditor
        name=""
        workspaceTaxes={settings.taxRates}
        initial={{
          currency: settings.defaultCurrency,
          taxes: settings.taxRates.filter((rate) => rate.isDefault),
          taxInclusive: settings.taxInclusive,
        }}
      />
    </>
  );
}
