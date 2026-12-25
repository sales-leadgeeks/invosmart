import type { Metadata } from "next";

import { InvoiceEditor } from "@/components/invoices/InvoiceEditor";
import { Notice, PageHeader } from "@/components/ui/Section";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.newInvoice") };
}

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { t, settings, scope, can } = await loadAppPage();
  const { client: clientId } = await searchParams;
  const client = clientId ? await db.client.findFirst({ where: { id: clientId, ...scope } }) : null;

  return (
    <>
      <PageHeader title={t("nav.newInvoice")} description={t("invoices.form.newDescription")} />
      {can("write") ? (
        <InvoiceEditor
          workspaceTaxes={settings.taxRates}
          initial={{
            client: client?.name,
            clientId: client?.id,
            currency: client?.currency ?? settings.defaultCurrency,
            taxes: settings.taxRates.filter((rate) => rate.isDefault),
            taxInclusive: settings.taxInclusive,
            issuedOn: toCalendarDate(new Date(), settings.timeZone),
            dueOn: "",
          }}
        />
      ) : (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      )}
    </>
  );
}
