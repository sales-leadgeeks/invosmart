import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PaidStamp } from "@/components/documents/PaidStamp";
import { AutoRefresh } from "@/components/payments/AutoRefresh";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { sharedPageLimit } from "@/components/share/PageLimit";
import { SharedDocument } from "@/components/share/SharedDocument";
import { FileLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Section";
import { db } from "@/lib/db";
import type { MessageKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { verifyInvoiceShareToken } from "@/lib/invoice-delivery";
import { documentTimeZone, howToPay, issuerOf } from "@/lib/invoices/issuer";
import { balanceDue } from "@/lib/invoices/ledger";
import { loadSharedInvoice } from "@/lib/invoices/pdf";
import { availableCheckoutProviders, pickShareCheckoutProvider } from "@/lib/payments/checkout";
import { isInvoicePayable } from "@/lib/payments/lifecycle";
import { areReceiptsEnabled } from "@/lib/receipts/guards";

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
  const limited = await sharedPageLimit();
  if (limited) return limited;
  const token = first(query.token);
  if (!token || !verifyInvoiceShareToken(token, id)) notFound();

  const invoice = await loadSharedInvoice(db, id);
  if (!invoice) notFound();

  const [{ t, format }, receipts] = await Promise.all([
    getI18n(documentTimeZone(invoice)),
    areReceiptsEnabled()
      ? db.receipt.findMany({ where: { payment: { invoiceId: id } }, select: { id: true, receiptNo: true }, orderBy: { createdAt: "asc" } })
      : [],
  ]);
  const providers = availableCheckoutProviders(invoice);
  const stripeEnabled = providers.includes("stripe");
  const midtransEnabled = providers.includes("midtrans");
  const defaultProvider = isInvoicePayable(invoice.status)
    ? pickShareCheckoutProvider({ currency: invoice.currency, stripeEnabled, midtransEnabled })
    : null;
  const payment = first(query.payment);
  const notice = payment && invoice.status !== "PAID" ? PAYMENT_NOTICES[payment] : undefined;

  const invoiceUrl = `/api/share/invoices/${encodeURIComponent(id)}`;
  const tokenQuery = `token=${encodeURIComponent(token)}`;

  return (
    <SharedDocument
      t={t}
      issuer={issuerOf(invoice)}
      title={t("pdf.invoice")}
      number={invoice.number}
      recipientLabel={t("pdf.billTo")}
      badge={<StatusBadge status={invoice.status} total={invoice.total} paid={invoice.paid} credited={invoice.credited} forClient />}
      recipient={invoice.client}
      facts={[
        [t("invoices.issueDate"), format.date(invoice.issuedAt)],
        [t("invoices.dueDate"), format.date(invoice.dueAt)],
      ]}
      document={invoice}
      settlement={{ paid: invoice.paid, credited: invoice.credited, balance: balanceDue(invoice) }}
      howToPay={howToPay(invoice)}
      answer={defaultProvider !== null}
      stamp={<PaidStamp paidAt={invoice.status === "PAID" ? (invoice.paidAt ?? invoice.updatedAt).toISOString() : null} />}
    >
      {notice ? (
        <>
          <Notice tone="info">{t(notice)}</Notice>
          {payment === "cancelled" ? null : <AutoRefresh />}
        </>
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
      <div className="flex flex-wrap gap-2">
        <FileLink href={`${invoiceUrl}/pdf?${tokenQuery}`}>{t("invoices.actions.downloadPdf")}</FileLink>
        {receipts.map((receipt) => (
          <FileLink key={receipt.id} href={`${invoiceUrl}/receipts/${receipt.id}?${tokenQuery}`}>
            {t("share.receipt", { number: receipt.receiptNo })}
          </FileLink>
        ))}
      </div>
    </SharedDocument>
  );
}
