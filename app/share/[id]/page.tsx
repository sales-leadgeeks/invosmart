import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentLines } from "@/components/documents/DocumentLines";
import { TotalsList } from "@/components/documents/TotalsList";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Card, CardBody, Notice } from "@/components/ui/Card";
import { db } from "@/lib/db";
import type { MessageKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { verifyInvoiceShareToken } from "@/lib/invoice-delivery";
import { readLineItems } from "@/lib/invoices/documents";
import { documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { loadInvoiceDocument } from "@/lib/invoices/pdf";
import { availableCheckoutProviders, pickShareCheckoutProvider } from "@/lib/payments/checkout";
import { isInvoicePayable } from "@/lib/payments/lifecycle";
import { readTaxLines } from "@/lib/tax";

import SharePayButton from "./SharePayButton";

type SearchValue = string | string[] | undefined;

type SharePageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: SearchValue; action?: SearchValue; payment?: SearchValue }>;
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("share.title"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const first = (value: SearchValue) => (Array.isArray(value) ? value[0] : value);

// Display-only notices for the provider return URL. They never change state:
// the status comes from invoice.status, which only signed provider webhooks
// move to PAID.
const PAYMENT_NOTICES: Record<string, MessageKey> = {
  success: "share.paymentProcessing",
  pending: "share.paymentPending",
  cancelled: "share.paymentCancelled",
};

export default async function SharedInvoicePage({ params, searchParams }: SharePageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const token = first(query.token);
  if (!token || !verifyInvoiceShareToken(token, id)) notFound();

  const invoice = await loadInvoiceDocument(db, { id });
  if (!invoice) notFound();

  const { t, format } = await getI18n(documentTimeZone(invoice));
  const issuer = issuerOf(invoice);
  const providers = availableCheckoutProviders(invoice.currency);
  const stripeEnabled = providers.includes("stripe");
  const midtransEnabled = providers.includes("midtrans");
  const defaultProvider = isInvoicePayable(invoice.status)
    ? pickShareCheckoutProvider({ currency: invoice.currency, stripeEnabled, midtransEnabled })
    : null;
  const payment = first(query.payment);
  const notice = payment && invoice.status !== "PAID" ? PAYMENT_NOTICES[payment] : undefined;

  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-4 py-8 sm:py-12">
      <Card>
        <CardBody className="flex flex-wrap items-start justify-between gap-4 border-b border-line">
          <div className="min-w-0">
            <p className="font-semibold">{issuer.name}</p>
            {issuer.address ? <p className="whitespace-pre-line text-sm text-muted">{issuer.address}</p> : null}
            <h1 className="mt-4 text-2xl">
              {t("pdf.invoice")} {invoice.number}
            </h1>
          </div>
          <StatusBadge status={invoice.status} />
        </CardBody>
        <CardBody className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-muted">{t("pdf.billTo")}</p>
            <p className="font-medium">{invoice.client}</p>
          </div>
          <div>
            <p className="text-muted">{t("invoices.issueDate")}</p>
            <p className="font-medium">{format.date(invoice.issuedAt)}</p>
          </div>
          <div>
            <p className="text-muted">{t("invoices.dueDate")}</p>
            <p className="font-medium">{format.date(invoice.dueAt)}</p>
          </div>
        </CardBody>
        <DocumentLines items={readLineItems(invoice.items)} currency={invoice.currency} />
        <CardBody className="flex justify-end border-t border-line">
          <TotalsList
            className="w-full max-w-xs"
            document={{
              currency: invoice.currency,
              subtotal: invoice.subtotal,
              discount: invoice.discount,
              total: invoice.total,
              taxes: readTaxLines(invoice),
              taxInclusive: invoice.taxInclusive,
            }}
          />
        </CardBody>
        {invoice.notes ? <CardBody className="whitespace-pre-line border-t border-line text-sm">{invoice.notes}</CardBody> : null}
        {notice ? (
          <CardBody className="border-t border-line">
            <Notice tone="info">{t(notice)}</Notice>
          </CardBody>
        ) : null}
        {defaultProvider ? (
          <SharePayButton
            invoiceId={invoice.id}
            token={token}
            stripeEnabled={stripeEnabled}
            midtransEnabled={midtransEnabled}
            defaultProvider={defaultProvider}
            autoStart={first(query.action) === "pay" && !payment}
          />
        ) : null}
      </Card>
      <p className="mt-4 text-center text-xs text-muted">{t("share.poweredBy")}</p>
    </main>
  );
}
