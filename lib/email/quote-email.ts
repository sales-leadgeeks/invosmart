import { toInstant } from "@/lib/dates";
import { createTranslator } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { formatRate } from "@/lib/invoices/calculate";
import { documentLocale, documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { formatMoney } from "@/lib/money";
import type { QuoteDocument } from "@/lib/quotes/document";
import { readTaxLines } from "@/lib/tax";

import type { InvoiceEmail } from "./invoice-email";
import { renderEmail, type EmailBlock } from "./template";

export const buildQuoteEmail = (quote: QuoteDocument, viewUrl: string): InvoiceEmail => {
  const locale = documentLocale(quote);
  const timeZone = documentTimeZone(quote);
  const t = createTranslator(locale);
  const money = (amount: number) => formatMoney(amount, quote.currency);
  const names = { number: quote.number, issuer: issuerOf(quote).name };
  const subject = t("email.quote.subject", names);
  const blocks: EmailBlock[] = [
    { kind: "text", text: t("email.greeting", { name: quote.client_rel?.name || quote.client }) },
    { kind: "text", text: t("email.quote.intro", names) },
    ...(quote.validUntil
      ? [{ kind: "text" as const, text: [`${t("email.quote.validLabel")} `, { strong: createFormatter(locale, timeZone).longDate(toInstant(quote.validUntil, timeZone)) }] }]
      : []),
    {
      kind: "summary",
      rows: [
        { label: t("invoices.subtotal"), value: money(quote.subtotal) },
        ...(quote.discount > 0 ? [{ label: t("documents.discount"), value: `-${money(quote.discount)}` }] : []),
        ...readTaxLines(quote).map((tax) => ({
          label: t(quote.taxInclusive ? "documents.taxIncluded" : "documents.taxLine", { name: tax.name, rate: formatRate(tax.rateBps) }),
          value: money(tax.amount),
        })),
        { label: t("invoices.total"), value: money(quote.total), strong: true },
      ],
    },
    { kind: "button", label: t("email.quote.view"), url: viewUrl },
  ];
  return {
    subject,
    ...renderEmail({ lang: locale, preview: subject, heading: t("email.quote.heading", names), blocks, footer: t("email.sentVia", { issuer: names.issuer }) }),
  };
};
