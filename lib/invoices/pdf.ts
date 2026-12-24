import type { Db } from "@/lib/db";
import { createTranslator } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { readLineItems } from "@/lib/invoices/documents";
import { documentLocale, documentRelations, documentTimeZone, issuerOf, type Issuer } from "@/lib/invoices/issuer";
import { safeRequest } from "@/lib/net/safe-request";
import { renderDocumentPdf, type PdfIssuer } from "@/lib/pdf/document";
import type { InvoiceStatusValue } from "@/lib/schemas";
import { readTaxLines } from "@/lib/tax";

/** The logo is a URL a member typed; a missing or unreachable one never blocks the PDF. */
export const loadLogo = async (logoUrl: string | null): Promise<Uint8Array | null> => {
  if (!logoUrl) return null;
  try {
    const { status, body } = await safeRequest(logoUrl, { timeoutMs: 5_000, maxBytes: 2_000_000 });
    return status === 200 ? body : null;
  } catch {
    return null;
  }
};

export const pdfIssuer = async ({ logoUrl, ...issuer }: Issuer): Promise<PdfIssuer> => ({ ...issuer, logo: await loadLogo(logoUrl) });

export const loadInvoiceDocument = (db: Pick<Db, "invoice">, where: { id: string; organizationId?: string; userId?: string }) =>
  db.invoice.findFirst({ where, include: documentRelations });

export type InvoiceDocument = NonNullable<Awaited<ReturnType<typeof loadInvoiceDocument>>>;

export const renderInvoicePdf = async (invoice: InvoiceDocument): Promise<Uint8Array> => {
  const locale = documentLocale(invoice);
  const timeZone = documentTimeZone(invoice);
  const t = createTranslator(locale);
  const format = createFormatter(locale, timeZone);
  const client = invoice.client_rel;
  return renderDocumentPdf({
    title: t("pdf.invoice"),
    number: invoice.number,
    locale,
    timeZone,
    status: t(`invoices.status.${invoice.status.toLowerCase() as Lowercase<InvoiceStatusValue>}`),
    issuer: await pdfIssuer(issuerOf(invoice)),
    recipient: { name: invoice.client, company: client?.company, address: client?.address, email: client?.email, taxId: client?.taxId },
    facts: [
      { label: t("invoices.issueDate"), value: format.date(invoice.issuedAt) },
      ...(invoice.dueAt ? [{ label: t("invoices.dueDate"), value: format.date(invoice.dueAt) }] : []),
    ],
    items: readLineItems(invoice.items),
    currency: invoice.currency,
    subtotal: invoice.subtotal,
    discount: invoice.discount,
    taxes: readTaxLines(invoice),
    taxInclusive: invoice.taxInclusive,
    total: invoice.total,
    notes: invoice.notes,
  });
};

/** `inline` file response that no shared cache keeps. */
export const pdfResponse = (bytes: Uint8Array, filename: string): Response =>
  new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename.replace(/[^\w.-]+/g, "-")}"`,
      "Cache-Control": "private, no-store",
    },
  });

