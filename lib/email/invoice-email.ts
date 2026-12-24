import { formatCurrency } from "@/lib/currency";
import { createTranslator, INTL_LOCALES, type Locale } from "@/lib/i18n/core";

import { renderEmail, type EmailBlock, type RenderedEmail } from "./template";

export type InvoiceEmailInput = {
  kind: "invoice" | "reminder";
  locale: Locale;
  invoiceNumber: string;
  clientName: string;
  issuerName: string;
  items: ReadonlyArray<{ description: string; quantity: number; price: number; amount: number }>;
  subtotal: number;
  tax: number;
  total: number;
  currency: string;
  dueAt?: Date | null;
  notes?: string | null;
  viewUrl: string;
  /** Public invoice URL that opens the payment step. */
  paymentUrl: string;
};

export type InvoiceEmail = RenderedEmail & { subject: string };

export const buildInvoiceEmail = (input: InvoiceEmailInput): InvoiceEmail => {
  const { kind, locale, invoiceNumber, issuerName, currency } = input;
  const t = createTranslator(locale);
  const money = (amount: number) => formatCurrency(amount, currency);
  const names = { number: invoiceNumber, issuer: issuerName };
  const subject = t(`email.invoice.${kind}Subject`, names);

  const blocks: EmailBlock[] = [
    { kind: "text", text: t("email.greeting", { name: input.clientName }) },
    { kind: "text", text: t(`email.invoice.${kind}Intro`, names) },
  ];
  if (input.dueAt) {
    const date = new Intl.DateTimeFormat(INTL_LOCALES[locale], { dateStyle: "long" }).format(input.dueAt);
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
      rows: input.items.map((item) => [item.description, String(item.quantity), money(item.price), money(item.amount)]),
    });
  }
  blocks.push({
    kind: "summary",
    rows: [
      { label: t("invoices.subtotal"), value: money(input.subtotal) },
      ...(input.tax > 0 ? [{ label: t("invoices.tax"), value: money(input.tax) }] : []),
      { label: t("invoices.total"), value: money(input.total), strong: true },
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
