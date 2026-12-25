import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { DocumentBody, Settled } from "@/components/documents/DocumentBody";
import { PaidStamp } from "@/components/documents/PaidStamp";
import { HeldPaper } from "@/components/motion/HeldPaper";
import { Travel } from "@/components/motion/Travel";
import { AutoRefresh } from "@/components/payments/AutoRefresh";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Notice, Section, SectionHeader } from "@/components/ui/Section";
import { getClientIp } from "@/lib/audit/auditLogger";
import { daysLate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { readLineItems } from "@/lib/invoices/documents";
import { getInvoiceForCurrentUser } from "@/lib/invoices/get-invoice";
import { balanceDue, isManualPayment, overpaid } from "@/lib/invoices/ledger";
import { loadAppPage } from "@/lib/invoices/page-data";
import { loadTimeline } from "@/lib/invoices/timeline";
import { formatMoney } from "@/lib/money";
import { availableCheckoutProviders } from "@/lib/payments/checkout";
import { areReceiptsEnabled } from "@/lib/receipts/guards";
import { readTaxLines } from "@/lib/tax";

import { InvoiceActions } from "./InvoiceActions";
import { InvoicePayments } from "./InvoicePayments";
import { InvoiceTimeline } from "./InvoiceTimeline";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("invoices.title") };
}

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ payment?: string }>;
};

export default async function InvoiceDetailPage({ params, searchParams }: PageProps) {
  const { t, format, can, scope, settings } = await loadAppPage();
  const { id } = await params;
  // The same function the API route uses, so authorization and the lazy
  // OVERDUE transition cannot drift between the two.
  const result = await getInvoiceForCurrentUser({
    id,
    ipAddress: getClientIp({ headers: await headers() } as unknown as Request),
  });
  if (!result.ok) {
    if (result.reason === "unauthorized") redirect("/auth/login");
    if (result.reason === "not_found" || result.reason === "invalid_id") notFound();
    throw new Error("Failed to load invoice detail");
  }

  const { invoice } = result;
  const [client, payments, creditNotes, timeline] = await Promise.all([
    invoice.clientId
      ? db.client.findFirst({ where: { id: invoice.clientId, ...scope }, select: { id: true, email: true, address: true } })
      : null,
    db.payment.findMany({
      where: { invoiceId: invoice.id },
      orderBy: { paidAt: "asc" },
      include: { receipts: { select: { id: true, receiptNo: true }, orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    db.creditNote.findMany({ where: { invoiceId: invoice.id }, orderBy: { issuedAt: "asc" } }),
    loadTimeline(db, invoice),
  ]);
  const balance = balanceDue(invoice);
  const excess = overpaid(invoice);
  const { payment } = await searchParams;
  const facts: Array<[string, string]> = [
    [t("invoices.issueDate"), format.date(invoice.issuedAt)],
    [t("invoices.dueDate"), format.date(invoice.dueAt)],
    ...(invoice.voidedAt ? [[t("invoices.timeline.VOIDED"), format.date(invoice.voidedAt)] as [string, string]] : []),
    ...(invoice.emailedAt ? [[t("invoices.lastSent"), format.dateTime(invoice.emailedAt)] as [string, string]] : []),
  ];

  const isDraft = invoice.status === "DRAFT";
  const settled = invoice.status === "PAID" || invoice.status === "VOID";

  return (
    <>
      <HeldPaper issued={!isDraft} />
      <header className="mb-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <h1 className="type-title flex flex-wrap items-center gap-x-4 gap-y-2">
            <Travel name={`document:${invoice.id}`} className="inline-block">
              {invoice.number}
            </Travel>
            <StatusBadge status={invoice.status} total={invoice.total} paid={invoice.paid} credited={invoice.credited} className="text-lg" />
          </h1>
          <p className="mt-1.5 text-lg font-semibold">
            {client ? (
              <Link href={`/app/clients/${client.id}`} className="ink-link">
                {invoice.client}
              </Link>
            ) : (
              invoice.client
            )}
          </p>
          {client?.email ? <p className="type-label break-all">{client.email}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <InvoiceActions
            canWrite={can("write")}
            providers={availableCheckoutProviders(invoice)}
            invoice={{
              id: invoice.id,
              number: invoice.number,
              client: invoice.client,
              status: invoice.status,
              currency: invoice.currency,
              balance,
              creditable: invoice.total - invoice.credited,
              settled: invoice.paid + invoice.credited,
              recipientEmail: client?.email ?? "",
            }}
          />
        </div>
      </header>
      {(payment === "success" || payment === "pending") && invoice.status !== "PAID" ? (
        <Notice tone="info" className="mb-8">
          {t("payments.confirming")}
          <AutoRefresh />
        </Notice>
      ) : null}
      {payment === "cancelled" ? (
        <Notice tone="warning" className="mb-8">
          {t("payments.cancelled")}
        </Notice>
      ) : null}

      {invoice.status === "VOID" ? (
        <Notice tone="warning" className="mb-8" title={t("invoices.voidNotice")}>
          {invoice.voidReason}
        </Notice>
      ) : null}
      {excess > 0 ? (
        <Notice tone="warning" className="mb-8">
          {t("invoices.overpaidNotice", { amount: formatMoney(excess, invoice.currency) })}
        </Notice>
      ) : null}

      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-7">
          <DocumentBody
            label={t(settled || isDraft ? "invoices.total" : "invoices.balanceDue")}
            amount={settled || isDraft ? invoice.total : balance}
            stamp={<PaidStamp paidAt={invoice.status === "PAID" ? (invoice.paidAt ?? invoice.updatedAt).toISOString() : null} />}
            settled={!settled && invoice.paid + invoice.credited > 0 && balance > 0 ? <Settled label={t("invoices.paid")} amount={invoice.paid + invoice.credited} total={invoice.total} currency={invoice.currency} /> : null}
            items={readLineItems(invoice.items)}
            totals={{
              currency: invoice.currency,
              subtotal: invoice.subtotal,
              discount: invoice.discount,
              total: invoice.total,
              taxes: readTaxLines(invoice),
              taxInclusive: invoice.taxInclusive,
              settlement: { paid: invoice.paid, credited: invoice.credited, balance },
            }}
          />
          <InvoicePayments
            invoiceId={invoice.id}
            currency={invoice.currency}
            canWrite={can("write")}
            receiptsEnabled={areReceiptsEnabled()}
            payments={payments.map((payment) => ({
              id: payment.id,
              amount: payment.paidAmount,
              refunded: payment.refundedAmount,
              paidAt: payment.paidAt.toISOString(),
              method: payment.method,
              note: payment.note,
              manual: isManualPayment(payment),
              receipt: payment.receipts[0] ? { id: payment.receipts[0].id, number: payment.receipts[0].receiptNo } : null,
            }))}
            creditNotes={creditNotes.map((note) => ({
              id: note.id,
              number: note.number,
              amount: note.amount,
              reason: note.reason,
              issuedAt: note.issuedAt.toISOString(),
            }))}
          />
          {invoice.notes ? (
            <Section>
              <SectionHeader title={t("documents.notes")} />
              <p className="max-w-[68ch] whitespace-pre-line">{invoice.notes}</p>
            </Section>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-7">
          <Section>
            <SectionHeader title={t("invoices.details")} />
            <dl className="grid gap-3 max-xl:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="type-label">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
              {invoice.status === "OVERDUE" && invoice.dueAt ? (
                <div>
                  <dt className="type-label">{t("invoices.status.overdue")}</dt>
                  <dd className="font-medium text-danger">{t("dashboard.daysLate", { days: daysLate(invoice.dueAt, new Date(), settings.timeZone) })}</dd>
                </div>
              ) : null}
            </dl>
          </Section>
          <InvoiceTimeline entries={timeline} currency={invoice.currency} t={t} format={format} />
        </div>
      </div>
    </>
  );
}
