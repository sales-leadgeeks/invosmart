import { timingSafeEqual } from "node:crypto";

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SheetPage } from "@/components/layout/SheetPage";
import { sharedPageLimit } from "@/components/share/PageLimit";
import { Notice } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { documentRelations, documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { formatMoney } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payments/methods";
import { logPublicVisit } from "@/lib/receipts/service";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ token?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("receipts.verifyTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const matches = (expected: string, given: string): boolean => {
  const [left, right] = [Buffer.from(expected), Buffer.from(given)];
  return left.length === right.length && timingSafeEqual(left, right);
};

export default async function ReceiptVerifyPage({ params, searchParams }: PageProps) {
  const [{ id }, { token }] = await Promise.all([params, searchParams]);
  if (typeof token !== "string" || !token) {
    const { t } = await getI18n();
    return (
      <SheetPage>
        <h1 className="sr-only">{t("receipts.verifyTitle")}</h1>
        <Notice tone="danger" title={t("receipts.tokenMissing")}>
          {t("receipts.tokenMissingDescription")}
        </Notice>
      </SheetPage>
    );
  }

  const limited = await sharedPageLimit();
  if (limited) return limited;

  const receipt = await db.receipt.findUnique({
    where: { id },
    include: { payment: { include: { invoice: { include: documentRelations } } } },
  });
  if (!receipt || !matches(receipt.verifyToken, token)) {
    if (receipt) await logPublicVisit(db, receipt.id, "VERIFY_FAILED", { reason: "invalid_token" });
    notFound();
  }
  await logPublicVisit(db, receipt.id, "VERIFY_SUCCESS");

  const { payment } = receipt;
  const { invoice } = payment;
  const { t, format } = await getI18n(documentTimeZone(invoice));
  const methodKey = paymentMethodKey(payment.method);
  const facts: Array<[string, string]> = [
    [t("pdf.receiptNumber"), receipt.receiptNo],
    [t("receipts.issuedOn"), format.longDate(receipt.createdAt)],
    [t("pdf.forInvoice"), invoice.number],
    [t("pdf.receivedFrom"), invoice.client],
    [t("payments.date"), format.longDate(payment.paidAt)],
    [t("payments.method"), methodKey ? t(methodKey) : (payment.method ?? "–")],
  ];

  return (
    <SheetPage>
      <h1 className="type-title">{t("receipts.verified")}</h1>
      <p className="mt-3 text-muted">{t("receipts.verifiedDescription", { issuer: issuerOf(invoice).name })}</p>
      <p className="type-figure mt-8 text-success">{formatMoney(payment.paidAmount, payment.paidCurrency)}</p>
      {payment.refundedAmount > 0 ? (
        <p className="mt-2 font-semibold text-warning">{t("payments.refunded", { amount: formatMoney(payment.refundedAmount, payment.paidCurrency) })}</p>
      ) : null}
      <dl className="ls-well mt-8 px-4 py-1.5 sm:px-5">
        {facts.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[9rem_minmax(0,1fr)] items-baseline gap-4 border-b border-line py-2.5 last:border-b-0">
            <dt className="type-label">{label}</dt>
            <dd className="break-words font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </SheetPage>
  );
}
