import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { InvoiceEditor } from "@/components/invoices/InvoiceEditor";
import { PageHeader } from "@/components/ui/Section";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { readDocumentContent } from "@/lib/invoices/documents";
import { loadAppPage } from "@/lib/invoices/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("invoices.edit") };
}

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { t, settings, scope, can } = await loadAppPage();
  const { id } = await params;
  const invoice = await db.invoice.findFirst({ where: { id, ...scope } });
  if (!invoice) notFound();
  if (!can("write")) redirect(`/app/invoices/${id}`);

  return (
    <>
      <PageHeader title={t("invoices.editNumber", { number: invoice.number })} />
      <InvoiceEditor
        workspaceTaxes={settings.taxRates}
        existing={{ id: invoice.id, status: invoice.status }}
        initial={{
          ...readDocumentContent(invoice),
          client: invoice.client,
          clientId: invoice.clientId,
          notes: invoice.notes,
          issuedOn: toCalendarDate(invoice.issuedAt, settings.timeZone),
          dueOn: invoice.dueAt ? toCalendarDate(invoice.dueAt, settings.timeZone) : "",
        }}
      />
    </>
  );
}
