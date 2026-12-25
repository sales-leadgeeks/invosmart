import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DocumentBody } from "@/components/documents/DocumentBody";
import { HeldPaper } from "@/components/motion/HeldPaper";
import { Travel } from "@/components/motion/Travel";
import { QuoteStateBadge } from "@/components/quotes/QuoteStateBadge";
import { Notice, Section, SectionHeader } from "@/components/ui/Section";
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
      <HeldPaper paper={state === "DRAFT" ? "original" : "copy"} />
      <header className="mb-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <h1 className="type-title flex flex-wrap items-center gap-x-4 gap-y-2">
            <Travel name={`document:${quote.id}`} className="inline-block">
              {quote.number}
            </Travel>
            <QuoteStateBadge state={state} className="text-lg" />
          </h1>
          <p className="mt-1.5 text-lg font-semibold">
            {quote.clientId ? (
              <Link href={`/app/clients/${quote.clientId}`} className="ink-link">
                {quote.client}
              </Link>
            ) : (
              quote.client
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
        </div>
      </header>
      {quote.decidedAt ? (
        <Notice
          tone={quote.status === "ACCEPTED" ? "success" : "warning"}
          className="mb-8"
          title={t(quote.status === "ACCEPTED" ? "quotes.acceptedOn" : "quotes.declinedOn", { date: format.dateTime(quote.decidedAt) })}
        >
          {quote.decidedBy ? t("quotes.answeredBy", { name: quote.decidedBy }) : t("quotes.answerRecorded")}
          {quote.declineReason ? <span className="mt-1 block">{quote.declineReason}</span> : null}
        </Notice>
      ) : null}
      {state === "EXPIRED" ? (
        <Notice tone="warning" className="mb-8">
          {t("quotes.expiredNotice")}
        </Notice>
      ) : null}
      <div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex min-w-0 flex-col gap-10">
          <DocumentBody
            label={t("invoices.total")}
            amount={quote.total}
            items={readLineItems(quote.items)}
            totals={{ currency: quote.currency, subtotal: quote.subtotal, discount: quote.discount, total: quote.total, taxes: readTaxLines(quote), taxInclusive: quote.taxInclusive }}
          />
          {quote.notes ? (
            <Section>
              <SectionHeader title={t("documents.notes")} />
              <p className="max-w-[68ch] whitespace-pre-line">{quote.notes}</p>
            </Section>
          ) : null}
        </div>
        <Section>
          <SectionHeader title={t("invoices.details")} />
            <dl className="grid gap-3 max-xl:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="type-label">{label}</dt>
                  <dd className="break-words font-medium">{value}</dd>
                </div>
              ))}
              {quote.invoice ? (
                <div>
                  <dt className="type-label">{t("quotes.invoice")}</dt>
                  <dd className="font-medium">
                    <Link href={`/app/invoices/${quote.invoice.id}`} className="ink-link">
                      {quote.invoice.number}
                    </Link>
                  </dd>
                </div>
              ) : null}
            </dl>
        </Section>
      </div>
    </>
  );
}
