import { createFormatter } from "@/lib/i18n/format";
import { createTranslator, type Locale } from "@/lib/i18n/core";
import { calculateInvoice, formatRate, type LineInput, type TaxLine } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";

import { hexColor, INK, MUTED, PAGE, PdfWriter, type FontChoice } from "./writer";

export type PdfIssuer = {
  name: string;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
  taxId?: string | null;
  logo?: Uint8Array | null;
  color: string;
  font: FontChoice;
};

export type PdfRecipient = { name: string; company?: string | null; address?: string | null; email?: string | null; taxId?: string | null };

export type PdfDocumentInput = {
  title: string;
  number: string;
  locale: Locale;
  timeZone: string;
  status?: string;
  issuer: PdfIssuer;
  recipient: PdfRecipient;
  /** Dates and references under the number. */
  facts: Array<{ label: string; value: string }>;
  items: LineInput[];
  currency: string;
  subtotal: number;
  discount: number;
  taxes: TaxLine[];
  taxInclusive: boolean;
  total: number;
  /** Rows after the total, for example payments and the balance due. */
  settlement?: Array<{ label: string; amount: number; strong?: boolean }>;
  notes?: string | null;
};

const RIGHT = PAGE.width - PAGE.margin;
const LEFT = PAGE.margin;

const compact = (values: Array<string | null | undefined>) => values.filter((value): value is string => Boolean(value?.trim()));

/** Invoice, quote or credit note as PDF, in the recipient's language. */
export const renderDocumentPdf = async (input: PdfDocumentInput): Promise<Uint8Array> => {
  const t = createTranslator(input.locale);
  const format = createFormatter(input.locale, input.timeZone);
  const money = (amount: number) => formatMoney(amount, input.currency);
  const brand = hexColor(input.issuer.color);
  const { lines } = calculateInvoice({ items: input.items, taxes: [] });
  const discounted = input.items.some((item) => item.discount);

  const columns = {
    name: { x: LEFT, width: discounted ? 200 : 255 },
    qty: { right: discounted ? 300 : 355 },
    price: { right: discounted ? 390 : 455 },
    discount: { right: 455 },
    amount: { right: RIGHT },
  };
  const tableHeader = (writer: PdfWriter) => {
    writer.fill(LEFT - 6, writer.y - 6, RIGHT - LEFT + 12, 20, hexColor("#f1f5f9"));
    const heading = { size: 9, bold: true, color: MUTED };
    writer.text(t("documents.itemName"), columns.name.x, heading);
    writer.text(t("documents.quantity"), columns.qty.right, { ...heading, align: "right" });
    writer.text(t("documents.price"), columns.price.right, { ...heading, align: "right" });
    if (discounted) writer.text(t("documents.discount"), columns.discount.right, { ...heading, align: "right" });
    writer.text(t("documents.amount"), columns.amount.right, { ...heading, align: "right" });
    writer.y -= 22;
  };

  let inTable = false;
  const writer = await PdfWriter.create({
    font: input.issuer.font,
    title: `${input.title} ${input.number}`,
    author: input.issuer.name,
    lang: input.locale,
    onNewPage: (current) => {
      current.text(`${input.title} ${input.number}`, LEFT, { size: 9, color: MUTED });
      current.y -= 24;
      if (inTable) tableHeader(current);
    },
  });

  // Issuer
  writer.fill(0, PAGE.height - 8, PAGE.width, 8, brand);
  const top = writer.y;
  if (input.issuer.logo) await writer.image(input.issuer.logo, { right: RIGHT, top: top + 10, width: 130, height: 60 });
  writer.y -= 4;
  writer.paragraph(input.issuer.name, LEFT, 330, { size: 16, bold: true });
  for (const line of compact([
    input.issuer.address,
    compact([input.issuer.email, input.issuer.phone]).join("  ·  "),
    input.issuer.taxId ? `${t("pdf.taxId")}: ${input.issuer.taxId}` : null,
  ])) {
    writer.paragraph(line, LEFT, 330, { size: 9, color: MUTED });
  }

  // Title, facts and recipient
  writer.y = Math.min(writer.y, top - 62) - 18;
  writer.text(input.title.toUpperCase(), LEFT, { size: 20, bold: true, color: brand });
  if (input.status) writer.text(input.status.toUpperCase(), RIGHT, { size: 11, bold: true, color: brand, align: "right" });
  writer.y -= 28;
  const blockTop = writer.y;
  writer.text(t("pdf.billTo"), LEFT, { size: 9, color: MUTED });
  writer.y -= 15;
  writer.paragraph(input.recipient.name, LEFT, 240, { size: 11, bold: true });
  for (const line of compact([
    input.recipient.company === input.recipient.name ? null : input.recipient.company,
    input.recipient.address,
    input.recipient.email,
    input.recipient.taxId ? `${t("pdf.taxId")}: ${input.recipient.taxId}` : null,
  ])) {
    writer.paragraph(line, LEFT, 240, { size: 9, color: MUTED });
  }
  const recipientBottom = writer.y;
  let factY = blockTop;
  for (const { label, value } of [{ label: t("pdf.number"), value: input.number }, ...input.facts]) {
    writer.text(label, 340, { size: 9, color: MUTED }, factY);
    writer.text(value, RIGHT, { size: 10, bold: true, align: "right" }, factY);
    factY -= 16;
  }
  writer.y = Math.min(recipientBottom, factY) - 16;

  // Items
  tableHeader(writer);
  inTable = true;
  input.items.forEach((item, index) => {
    const nameLines = writer.wrap(item.name, columns.name.width, 10);
    writer.ensure(Math.min(nameLines.length, 3) * 14 + 8);
    writer.text(String(item.qty), columns.qty.right, { align: "right" });
    writer.text(money(item.price), columns.price.right, { align: "right" });
    if (item.discount) {
      const value = item.discount.type === "PERCENT" ? formatRate(item.discount.value) : money(item.discount.value);
      writer.text(value, columns.discount.right, { align: "right" });
    }
    writer.text(money(lines[index]), columns.amount.right, { align: "right" });
    writer.paragraph(item.name, columns.name.x, columns.name.width, { lineHeight: 14 });
    writer.y += 7;
    writer.rule();
    writer.y -= 15;
  });
  inTable = false;

  // Totals stay together on one page.
  const rows: Array<{ label: string; value: string; strong?: boolean }> = [
    { label: t("invoices.subtotal"), value: money(input.subtotal) },
    ...(input.discount > 0 ? [{ label: t("documents.discount"), value: `-${money(input.discount)}` }] : []),
    ...input.taxes.map((tax) => ({
      label: t(input.taxInclusive ? "documents.taxIncluded" : "documents.taxLine", { name: tax.name, rate: formatRate(tax.rateBps) }),
      value: money(tax.amount),
    })),
    { label: t("invoices.total"), value: money(input.total), strong: true },
    ...(input.settlement ?? []).map(({ label, amount, strong }) => ({ label, value: money(amount), strong })),
  ];
  writer.ensure(rows.length * 18 + 10);
  writer.y -= 6;
  for (const { label, value, strong } of rows) {
    const style = { size: strong ? 12 : 10, bold: strong, color: strong ? INK : MUTED };
    writer.text(label, 330, style);
    writer.text(value, RIGHT, { ...style, color: INK, align: "right" });
    writer.y -= 18;
  }

  if (input.notes?.trim()) {
    writer.ensure(50);
    writer.y -= 8;
    writer.text(t("documents.notes"), LEFT, { size: 9, color: MUTED });
    writer.y -= 15;
    writer.paragraph(input.notes, LEFT, RIGHT - LEFT, { size: 10 });
  }

  const printedAt = format.dateTime(new Date());
  return writer.finish((page, pages) => t("pdf.footer", { date: printedAt, page, pages }));
};
