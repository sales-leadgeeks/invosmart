import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { readDocumentContent } from "@/lib/invoices/documents";
import { loadAppPage } from "@/lib/invoices/page-data";

import { QuoteEditor } from "../../QuoteEditor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("quotes.edit") };
}

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { t, settings, organizationId, can } = await loadAppPage();
  const { id } = await params;
  const quote = await db.quote.findFirst({ where: { id, organizationId } });
  if (!quote) notFound();
  if (!can("write") || quote.status === "ACCEPTED") redirect(`/app/quotes/${id}`);
  return (
    <>
      <PageHeader title={t("quotes.editTitle", { number: quote.number })} />
      <QuoteEditor
        id={id}
        sent={quote.status === "SENT"}
        workspaceTaxes={settings.taxRates}
        initial={{ ...readDocumentContent(quote), client: quote.client, clientId: quote.clientId, notes: quote.notes }}
        issuedOn={quote.issuedOn}
        validUntil={quote.validUntil ?? ""}
      />
    </>
  );
}
