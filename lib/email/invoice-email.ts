import { readLineItems } from "@/lib/invoices/documents";
import { balanceDue } from "@/lib/invoices/ledger";
import { documentLocale, documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import type { InvoiceDocument } from "@/lib/invoices/pdf";
import { formatMoney } from "@/lib/money";
import { readTaxLines } from "@/lib/tax";
import { createTranslator, type Locale } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { calculateInvoice, formatRate, type LineInput, type TaxLine } from "@/lib/invoices/calculate";

import { renderEmail, type EmailBlock, type RenderedEmail } from "./template";

export type InvoiceEmailInput = {
  kind: "invoice" | "reminder";
  locale: Locale;
  invoiceNumber: string;
  clientName: string;
  issuerName: string;
  timeZone: string;
  items: LineInput[];
  subtotal: number;
  discount: number;
  taxes: TaxLine[];
  taxInclusive: boolean;
  total: number;
  /** Payments and credit so far, and what is left; none for a fresh invoice. */
  settlement?: { paid: number; credited: number; balance: number };
  currency: string;
  dueAt?: Date | null;
  notes?: string | null;
  viewUrl: string;
  /** Public invoice URL that opens the payment step. */
  paymentUrl: string;
};

/** The parts of the email that come from the stored invoice. */
export const invoiceEmailContent = (invoice: InvoiceDocument) => ({
  locale: documentLocale(invoice),
  timeZone: documentTimeZone(invoice),
  invoiceNumber: invoice.number,
  clientName: invoice.client_rel?.name || invoice.client,
  issuerName: issuerOf(invoice).name,
  items: readLineItems(invoice.items),
  subtotal: invoice.subtotal,
  discount: invoice.discount,
  taxes: readTaxLines(invoice),
  taxInclusive: invoice.taxInclusive,
  total: invoice.total,
  settlement: { paid: invoice.paid, credited: invoice.credited, balance: balanceDue(invoice) },
  currency: invoice.currency,
  dueAt: invoice.dueAt,
  notes: invoice.notes,
});

export type InvoiceEmail = RenderedEmail & { subject: string };

export const buildInvoiceEmail = (input: InvoiceEmailInput): InvoiceEmail => {
  const { kind, locale, invoiceNumber, issuerName, currency } = input;
  const t = createTranslator(locale);
  const money = (amount: number) => formatMoney(amount, currency);
  const { lines } = calculateInvoice({ items: input.items, taxes: [] });
  const names = { number: invoiceNumber, issuer: issuerName };
  const subject = t(`email.invoice.${kind}Subject`, names);

  const blocks: EmailBlock[] = [
    { kind: "text", text: t("email.greeting", { name: input.clientName }) },
    { kind: "text", text: t(`email.invoice.${kind}Intro`, names) },
  ];
  if (input.dueAt) {
    const date = createFormatter(locale, input.timeZone).longDate(input.dueAt);
    blocks.push({ kind: "text", text: [`${t("email.invoice.dueLabel")} `, { strong: date }] });
  }
  if (input.items.length > 0) {
    blocks.push({
      kind: "table",
      columns: [
        { label: t("email.invoice.item") },
        { label: t("email.invoice.quantity"), align: "center" },
        { label: t("email.invoice.price"), align: "right" },
        { label: t("email.invoice.amount"), align: "right" },
      ],
      rows: input.items.map((item, index) => [item.name, String(item.qty), money(item.price), money(lines[index])]),
    });
  }
  const { paid = 0, credited = 0, balance = 0 } = input.settlement ?? {};
  const settled =
    paid > 0 || credited > 0
      ? [
          ...(paid > 0 ? [{ label: t("invoices.paid"), value: `-${money(paid)}` }] : []),
          ...(credited > 0 ? [{ label: t("invoices.credited"), value: `-${money(credited)}` }] : []),
          { label: t("invoices.balanceDue"), value: money(balance), strong: true },
        ]
      : [];
  blocks.push({
    kind: "summary",
    rows: [
      { label: t("invoices.subtotal"), value: money(input.subtotal) },
      ...(input.discount > 0 ? [{ label: t("documents.discount"), value: `-${money(input.discount)}` }] : []),
      ...input.taxes.map((tax) => ({
        label: t(input.taxInclusive ? "documents.taxIncluded" : "documents.taxLine", { name: tax.name, rate: formatRate(tax.rateBps) }),
        value: money(tax.amount),
      })),
      { label: t("invoices.total"), value: money(input.total), strong: true },
      ...settled,
    ],
  });
  if (input.notes) blocks.push({ kind: "note", label: t("invoices.notes"), text: input.notes });
  blocks.push(
    { kind: "button", label: t("email.invoice.pay"), url: input.paymentUrl },
    { kind: "button", label: t("email.invoice.view"), url: input.viewUrl, secondary: true },
  );

  return {
    subject,
    ...renderEmail({
      lang: locale,
      preview: subject,
      heading: t("email.invoice.heading", names),
      blocks,
      footer: t("email.sentVia", { issuer: issuerName }),
    }),
  };
};
