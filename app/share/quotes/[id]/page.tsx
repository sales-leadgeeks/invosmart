import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { QuoteStateBadge } from "@/components/quotes/QuoteStateBadge";
import { sharedPageLimit } from "@/components/share/PageLimit";
import { SharedDocument } from "@/components/share/SharedDocument";
import { FileLink } from "@/components/ui/Button";
import { CardBody, Notice } from "@/components/ui/Card";
import { toCalendarDate, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { firstParam, type SearchParams } from "@/lib/lists";
import { loadQuoteDocument } from "@/lib/quotes/document";
import { quoteState } from "@/lib/quotes/service";
import { isQuoteToken } from "@/lib/quotes/share";

import { QuoteAnswer } from "./QuoteAnswer";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("pdf.quote"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function SharedQuotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const limited = await sharedPageLimit();
  if (limited) return limited;
  const token = firstParam(query.token);
  if (!token || !isQuoteToken(id, token)) notFound();
  const quote = await loadQuoteDocument(db, { id });
  if (!quote || quote.status === "DRAFT") notFound();

  const timeZone = documentTimeZone(quote);
  const { t, format } = await getI18n(timeZone);
  const issuer = issuerOf(quote);
  const state = quoteState(quote, toCalendarDate(new Date(), timeZone));
  const date = (value: string) => format.date(toInstant(value, timeZone));

  return (
    <SharedDocument
      t={t}
      issuer={issuer}
      title={t("pdf.quote")}
      number={quote.number}
      recipientLabel={t("pdf.quoteFor")}
      badge={<QuoteStateBadge state={state} />}
      recipient={quote.client}
      facts={[
        [t("quotes.issuedOn"), date(quote.issuedOn)],
        [t("quotes.validUntil"), quote.validUntil ? date(quote.validUntil) : "–"],
      ]}
      document={quote}
    >
      <CardBody className="border-t border-line">
        {state === "SENT" ? <QuoteAnswer quoteId={quote.id} token={token} revision={quote.revision} /> : null}
        {state === "EXPIRED" ? <Notice tone="warning">{t("share.quoteExpired", { issuer: issuer.name })}</Notice> : null}
        {state === "ACCEPTED" || state === "DECLINED" ? (
          <Notice tone={state === "ACCEPTED" ? "success" : "info"} title={t(state === "ACCEPTED" ? "share.quoteAccepted" : "share.quoteDeclined")}>
            {quote.decidedAt ? format.dateTime(quote.decidedAt) : null}
          </Notice>
        ) : null}
      </CardBody>
      <CardBody className="border-t border-line">
        <FileLink href={`/api/share/quotes/${encodeURIComponent(id)}/pdf?token=${encodeURIComponent(token)}`}>{t("invoices.actions.downloadPdf")}</FileLink>
      </CardBody>
    </SharedDocument>
  );
}
