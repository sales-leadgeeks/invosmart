import { timingSafeEqual } from "node:crypto";

import { BadgeCheck } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { sharedPageLimit } from "@/components/share/PageLimit";
import { Card, CardBody, Notice } from "@/components/ui/Card";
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
  const shell = "mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-4 py-10";
  if (typeof token !== "string" || !token) {
    const { t } = await getI18n();
    return (
      <main className={shell}>
        <h1 className="sr-only">{t("receipts.verifyTitle")}</h1>
        <Notice tone="danger" title={t("receipts.tokenMissing")}>
          {t("receipts.tokenMissingDescription")}
        </Notice>
      </main>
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
    <main className={shell}>
      <Card>
        <CardBody className="flex flex-col items-center gap-2 border-b border-line py-8 text-center">
          <BadgeCheck className="size-12 text-success" aria-hidden />
          <h1 className="text-2xl">{t("receipts.verified")}</h1>
          <p className="text-sm text-muted">{t("receipts.verifiedDescription", { issuer: issuerOf(invoice).name })}</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{formatMoney(payment.paidAmount, payment.paidCurrency)}</p>
          {payment.refundedAmount > 0 ? (
            <p className="text-sm text-warning">{t("payments.refunded", { amount: formatMoney(payment.refundedAmount, payment.paidCurrency) })}</p>
          ) : null}
        </CardBody>
        <CardBody>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted">{label}</dt>
                <dd className="break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>
    </main>
  );
}
