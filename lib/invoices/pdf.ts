import type { CreditNoteRow, Db } from "@/lib/db";
import { createTranslator, type Translate } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { readLineItems } from "@/lib/invoices/documents";
import { documentLocale, documentRelations, documentTimeZone, howToPay, issuerOf, type Issuer } from "@/lib/invoices/issuer";
import { balanceDue } from "@/lib/invoices/ledger";
import { safeRequest } from "@/lib/net/safe-request";
import { renderDocumentPdf } from "@/lib/pdf/document";
import type { PdfIssuer, PdfRecipient } from "@/lib/pdf/header";
import type { InvoiceStatusValue } from "@/lib/schemas";
import { readTaxLines } from "@/lib/tax";
import { inOpenWorkspace } from "@/lib/workspaces";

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

type Recipient = { client: string; client_rel: { company: string | null; address: string | null; email: string | null; taxId: string | null } | null };

export const pdfRecipient = ({ client, client_rel: details }: Recipient): PdfRecipient => ({
  name: client,
  company: details?.company,
  address: details?.address,
  email: details?.email,
  taxId: details?.taxId,
});

export const loadInvoiceDocument = (db: Pick<Db, "invoice">, where: { id: string; organizationId?: string; userId?: string }) =>
  db.invoice.findFirst({ where, include: documentRelations });

/** For a verified link, which stops working when the workspace is closed. */
export const loadSharedInvoice = (db: Pick<Db, "invoice">, id: string) =>
  db.invoice.findFirst({ where: { id, ...inOpenWorkspace }, include: documentRelations });

export type InvoiceDocument = NonNullable<Awaited<ReturnType<typeof loadInvoiceDocument>>>;

export const renderInvoicePdf = async (invoice: InvoiceDocument): Promise<Uint8Array> => {
  const locale = documentLocale(invoice);
  const timeZone = documentTimeZone(invoice);
  const t = createTranslator(locale);
  const format = createFormatter(locale, timeZone);
  return renderDocumentPdf({
    title: t("pdf.invoice"),
    number: invoice.number,
    locale,
    timeZone,
    status: t(`invoices.status.${invoice.status.toLowerCase() as Lowercase<InvoiceStatusValue>}`),
    issuer: await pdfIssuer(issuerOf(invoice)),
    recipient: pdfRecipient(invoice),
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
    settlement: settlementRows(invoice, t),
    howToPay: howToPay(invoice),
    notes: invoice.notes,
  });
};

/** What was paid and credited, when anything was, and what is left. */
export const settlementRows = (
  invoice: Pick<InvoiceDocument, "status" | "total" | "paid" | "credited">,
  t: Translate,
): Array<{ label: string; amount: number; strong?: boolean }> => {
  if (invoice.paid <= 0 && invoice.credited <= 0) return [];
  return [
    ...(invoice.paid > 0 ? [{ label: t("invoices.paid"), amount: -invoice.paid }] : []),
    ...(invoice.credited > 0 ? [{ label: t("invoices.credited"), amount: -invoice.credited }] : []),
    { label: t("invoices.balanceDue"), amount: balanceDue(invoice), strong: true },
  ];
};

export const renderCreditNotePdf = async (invoice: InvoiceDocument, creditNote: CreditNoteRow): Promise<Uint8Array> => {
  const locale = documentLocale(invoice);
  const timeZone = documentTimeZone(invoice);
  const t = createTranslator(locale);
  const format = createFormatter(locale, timeZone);
  return renderDocumentPdf({
    title: t("pdf.creditNote"),
    number: creditNote.number,
    locale,
    timeZone,
    issuer: await pdfIssuer(issuerOf(invoice)),
    recipient: pdfRecipient(invoice),
    facts: [
      { label: t("invoices.issueDate"), value: format.date(creditNote.issuedAt) },
      { label: t("pdf.forInvoice"), value: invoice.number },
    ],
    items: [{ name: creditNote.reason, qty: 1, price: creditNote.amount }],
    currency: creditNote.currency,
    subtotal: creditNote.amount,
    discount: 0,
    // The credited amount contains the credited taxes.
    taxes: readTaxLines({ taxes: creditNote.taxes, subtotal: creditNote.amount, tax: creditNote.tax }),
    taxInclusive: true,
    total: creditNote.amount,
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

