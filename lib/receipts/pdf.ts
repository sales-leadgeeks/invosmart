import type { Receipt } from "@prisma/client";

import type { InvoiceRow, PaymentRow } from "@/lib/db";
import { createTranslator, type MessageKey } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { documentLocale, documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { loadLogo } from "@/lib/invoices/pdf";
import type { InvoiceDocument } from "@/lib/invoices/pdf";
import { formatMoney } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payments/methods";
import { hexColor, INK, MUTED, PAGE, PdfWriter } from "@/lib/pdf/writer";

export type ReceiptDocument = Receipt & {
  payment: PaymentRow & { invoice: InvoiceRow & Pick<InvoiceDocument, "organization" | "client_rel" | "user"> };
};

const LEFT = PAGE.margin;
const RIGHT = PAGE.width - PAGE.margin;

/** Where the stamp goes; the company logo is printed next to it when enabled. */
const STAMP_X: Record<Receipt["positionPreset"], number> = { bottom_left: LEFT + 10, center: PAGE.width / 2 - 70, bottom_right: RIGHT - 160 };

/** Proof of one payment, in the client's language. */
export async function generateReceiptPdf(receipt: ReceiptDocument, verifyUrl?: string): Promise<Uint8Array> {
  const { payment } = receipt;
  const { invoice } = payment;
  const locale = documentLocale(invoice);
  const t = createTranslator(locale);
  const format = createFormatter(locale, documentTimeZone(invoice));
  const issuer = issuerOf(invoice);
  const brand = hexColor(issuer.color);
  const logo = await loadLogo(issuer.logoUrl);
  const writer = await PdfWriter.create({ font: issuer.font, title: `${t("pdf.receipt")} ${receipt.receiptNo}`, author: issuer.name, lang: locale });

  writer.fill(0, PAGE.height - 8, PAGE.width, 8, brand);
  const top = writer.y;
  if (logo) await writer.image(logo, { right: RIGHT, top: top + 10, width: 130, height: 60 });
  writer.y -= 4;
  writer.paragraph(issuer.name, LEFT, 330, { size: 16, bold: true });
  for (const line of [issuer.address, [issuer.email, issuer.phone].filter(Boolean).join("  ·  "), issuer.taxId ? `${t("pdf.taxId")}: ${issuer.taxId}` : null]) {
    if (line) writer.paragraph(line, LEFT, 330, { size: 9, color: MUTED });
  }

  writer.y = Math.min(writer.y, top - 62) - 18;
  writer.text(t("pdf.receipt").toUpperCase(), LEFT, { size: 20, bold: true, color: brand });
  writer.y -= 34;

  const methodKey = paymentMethodKey(payment.method);
  const rows: Array<[MessageKey, string]> = [
    ["pdf.receiptNumber", receipt.receiptNo],
    ["pdf.receivedFrom", invoice.client],
    ["pdf.forInvoice", invoice.number],
    ["payments.date", format.longDate(payment.paidAt)],
    ["payments.method", methodKey ? t(methodKey) : (payment.method ?? "–")],
    ["pdf.invoiceTotal", formatMoney(invoice.total, invoice.currency)],
  ];
  for (const [key, value] of rows) {
    writer.text(t(key), LEFT, { color: MUTED });
    writer.paragraph(value, LEFT + 150, RIGHT - LEFT - 150, { bold: true, lineHeight: 20 });
  }
  if (payment.note) {
    writer.text(t("payments.note"), LEFT, { color: MUTED });
    writer.paragraph(payment.note, LEFT + 150, RIGHT - LEFT - 150);
    writer.y -= 6;
  }

  writer.ensure(60);
  writer.y -= 30;
  writer.fill(LEFT, writer.y - 14, RIGHT - LEFT, 40, hexColor("#f1f5f9"));
  writer.text(t("pdf.amountReceived"), LEFT + 14, { size: 11, color: INK });
  writer.text(formatMoney(payment.paidAmount, payment.paidCurrency), RIGHT - 14, { size: 16, bold: true, align: "right" });
  writer.y -= 34;
  if (payment.refundedAmount > 0) {
    writer.text(t("payments.refunded", { amount: formatMoney(payment.refundedAmount, payment.paidCurrency) }), RIGHT - 14, { color: MUTED, align: "right" });
    writer.y -= 20;
  }

  writer.ensure(150);
  const stampY = writer.y - 90;
  const stampX = STAMP_X[receipt.positionPreset];
  if (receipt.stampPaidEnabled) writer.stamp(t("pdf.paidStamp"), { x: stampX, y: stampY, color: hexColor("#15803d") });
  if (receipt.stampCompanySealEnabled && logo) {
    const beside = receipt.positionPreset === "bottom_right" ? stampX - 20 : stampX + 250;
    await writer.image(logo, { right: beside, top: stampY + 50, width: 90, height: 60 });
  }
  if (receipt.signatureEnabled) {
    const x = receipt.positionPreset === "bottom_left" ? RIGHT - 170 : LEFT;
    writer.fill(x, stampY, 170, 0.8, MUTED);
    writer.text(invoice.user.name || issuer.name, x, { bold: true }, stampY - 14);
    writer.text(issuer.name, x, { size: 9, color: MUTED }, stampY - 27);
  }
  writer.y = stampY - 60;

  if (verifyUrl) {
    writer.ensure(40);
    writer.text(t("pdf.verifyAt"), LEFT, { size: 8, color: MUTED });
    writer.y -= 11;
    writer.paragraph(verifyUrl, LEFT, RIGHT - LEFT, { size: 8, color: MUTED });
  }
  return writer.finish((page, pages) => t("pdf.footer", { date: format.dateTime(new Date()), page, pages }));
}
