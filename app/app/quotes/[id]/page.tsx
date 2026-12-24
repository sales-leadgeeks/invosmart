import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DocumentLines } from "@/components/documents/DocumentLines";
import { TotalsList } from "@/components/documents/TotalsList";
import { QuoteStateBadge } from "@/components/quotes/QuoteStateBadge";
import { Card, CardBody, CardHeader, Notice, PageHeader } from "@/components/ui/Card";
import { toCalendarDate, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { readLineItems } from "@/lib/invoices/documents";
import { loadAppPage } from "@/lib/invoices/page-data";
import { loadQuoteDocument } from "@/lib/quotes/document";
import { quoteState } from "@/lib/quotes/service";
import { quoteLink } from "@/lib/quotes/share";
import { readTaxLines } from "@/lib/tax";

import { QuoteActions } from "./QuoteActions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("quotes.title") };
}

export default async function QuoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, format, organizationId, can } = await loadAppPage();
  const { id } = await params;
  const quote = await loadQuoteDocument(db, { id, organizationId });
  if (!quote) notFound();
  const state = quoteState(quote, toCalendarDate(new Date(), format.timeZone));
  const date = (value: string | null) => (value ? format.date(toInstant(value, format.timeZone)) : "–");
  const facts: Array<[string, string]> = [
    [t("quotes.issuedOn"), date(quote.issuedOn)],
    [t("quotes.validUntil"), date(quote.validUntil)],
    ...(quote.sentAt ? [[t("quotes.sentAt"), format.dateTime(quote.sentAt)] as [string, string]] : []),
    ...(quote.sentTo ? [[t("quotes.sentTo"), quote.sentTo] as [string, string]] : []),
  ];

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {quote.number}
            <QuoteStateBadge state={state} />
          </span>
        }
        actions={
          <QuoteActions
            canWrite={can("write")}
            quote={{
              id: quote.id,
              number: quote.number,
              state,
              invoiceId: quote.invoice?.id ?? null,
              recipientEmail: quote.client_rel?.email ?? "",
              link: can("write") && quote.status !== "DRAFT" ? quoteLink(quote.id) : null,
            }}
          />
        }
      />
      {quote.decidedAt ? (
        <Notice
          tone={quote.status === "ACCEPTED" ? "success" : "warning"}
          className="mb-5"
          title={t(quote.status === "ACCEPTED" ? "quotes.acceptedOn" : "quotes.declinedOn", { date: format.dateTime(quote.decidedAt) })}
        >
          {quote.decidedBy ? t("quotes.answeredBy", { name: quote.decidedBy }) : t("quotes.answerRecorded")}
          {quote.declineReason ? <span className="mt-1 block">{quote.declineReason}</span> : null}
        </Notice>
      ) : null}
      {state === "EXPIRED" ? (
        <Notice tone="warning" className="mb-5">
          {t("quotes.expiredNotice")}
        </Notice>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader title={t("documents.items")} />
            <DocumentLines items={readLineItems(quote.items)} currency={quote.currency} />
            <CardBody className="flex justify-end border-t border-line">
              <TotalsList
                className="w-full max-w-xs"
                document={{
                  currency: quote.currency,
                  subtotal: quote.subtotal,
                  discount: quote.discount,
                  total: quote.total,
                  taxes: readTaxLines(quote),
                  taxInclusive: quote.taxInclusive,
                }}
              />
            </CardBody>
          </Card>
          {quote.notes ? (
            <Card>
              <CardHeader title={t("documents.notes")} />
              <CardBody className="whitespace-pre-line text-sm">{quote.notes}</CardBody>
            </Card>
          ) : null}
        </div>
        <Card>
          <CardHeader title={t("invoices.details")} />
          <CardBody>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-muted">{t("documents.client")}</dt>
                <dd className="font-medium">
                  {quote.clientId ? (
                    <Link href={`/app/clients/${quote.clientId}`} className="text-primary-ink underline-offset-2 hover:underline">
                      {quote.client}
                    </Link>
                  ) : (
                    quote.client
                  )}
                </dd>
              </div>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="break-words font-medium">{value}</dd>
                </div>
              ))}
              {quote.invoice ? (
                <div>
                  <dt className="text-muted">{t("quotes.invoice")}</dt>
                  <dd className="font-medium">
                    <Link href={`/app/invoices/${quote.invoice.id}`} className="text-primary-ink underline-offset-2 hover:underline">
                      {quote.invoice.number}
                    </Link>
                  </dd>
                </div>
              ) : null}
            </dl>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
