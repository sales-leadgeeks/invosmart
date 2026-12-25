import { assertMayEmailClients } from "@/lib/auth/confirmed-email";
import { toInstant } from "@/lib/dates";
import type { Db } from "@/lib/db";
import { buildQuoteEmail } from "@/lib/email/quote-email";
import { isEmailConfigured, sendEmail } from "@/lib/email/send";
import { DomainError, notFoundError } from "@/lib/errors";
import { createTranslator } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { readLineItems } from "@/lib/invoices/documents";
import { documentLocale, documentRelations, documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { pdfIssuer, pdfRecipient } from "@/lib/invoices/pdf";
import type { InvoiceActor } from "@/lib/invoices/service";
import { renderDocumentPdf } from "@/lib/pdf/document";
import { readTaxLines } from "@/lib/tax";

import { markQuoteSent, type QuoteState } from "./service";
import { quoteLink } from "./share";

export const loadQuoteDocument = (db: Pick<Db, "quote">, where: { id: string; organizationId?: string }) =>
  db.quote.findFirst({ where, include: { ...documentRelations, invoice: { select: { id: true, number: true, status: true } } } });

export type QuoteDocument = NonNullable<Awaited<ReturnType<typeof loadQuoteDocument>>>;

export const renderQuotePdf = async (quote: QuoteDocument, state: QuoteState): Promise<Uint8Array> => {
  const locale = documentLocale(quote);
  const timeZone = documentTimeZone(quote);
  const t = createTranslator(locale);
  const format = createFormatter(locale, timeZone);
  const date = (value: string) => format.date(toInstant(value, timeZone));
  return renderDocumentPdf({
    title: t("pdf.quote"),
    number: quote.number,
    locale,
    timeZone,
    status: t(`quotes.states.${state}`),
    issuer: await pdfIssuer(issuerOf(quote)),
    recipient: pdfRecipient(quote),
    recipientLabel: t("pdf.quoteFor"),
    facts: [
      { label: t("quotes.issuedOn"), value: date(quote.issuedOn) },
      ...(quote.validUntil ? [{ label: t("quotes.validUntil"), value: date(quote.validUntil) }] : []),
    ],
    items: readLineItems(quote.items),
    currency: quote.currency,
    subtotal: quote.subtotal,
    discount: quote.discount,
    taxes: readTaxLines(quote),
    taxInclusive: quote.taxInclusive,
    total: quote.total,
    notes: quote.notes,
  });
};

/** Emails the quote with its link; a draft counts as sent once the provider took the email. */
export const sendQuote = async (db: Db, actor: InvoiceActor, id: string, to?: string) => {
  const quote = actor.organizationId ? await loadQuoteDocument(db, { id, organizationId: actor.organizationId }) : null;
  if (!quote) throw notFoundError("Quote");
  if (quote.status !== "DRAFT" && quote.status !== "SENT") throw new DomainError("QUOTE_NOT_OPEN", "This quote is not waiting for an answer", 409);
  const recipient = to?.trim().toLowerCase() || quote.client_rel?.email || "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || recipient.length > 320) {
    throw new DomainError("INVALID_RECIPIENT", "A valid recipient email is required", 400, "to");
  }
  if (!isEmailConfigured()) throw new DomainError("EMAIL_NOT_CONFIGURED", "Email is not configured", 503);
  await assertMayEmailClients(db, actor.userId);

  const result = await sendEmail({
    to: recipient,
    ...buildQuoteEmail(quote, quoteLink(quote.id)),
    tags: [{ name: "quote_id", value: quote.id }],
    // A double click sends one email; sending again a minute later is allowed.
    idempotencyKey: `quote-${quote.id}-${quote.revision}-${recipient}-${Math.floor(Date.now() / 60_000)}`,
  });
  if (!result.ok) {
    throw result.retryable
      ? new DomainError("EMAIL_UNAVAILABLE", "The email could not be sent; try again later", 503)
      : new DomainError("EMAIL_REJECTED", "The provider refused the email", 502);
  }
  return markQuoteSent(db, actor, id, recipient);
};
