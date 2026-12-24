import type { Translate } from "@/lib/i18n/core";

import { hexColor, MUTED, PAGE, type FontChoice, type PdfWriter } from "./writer";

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

const RIGHT = PAGE.width - PAGE.margin;
const LEFT = PAGE.margin;

const compact = (values: Array<string | null | undefined>) => values.filter((value): value is string => Boolean(value?.trim()));

/** Brand bar, issuer with logo, and the document title; the cursor ends below the title. */
export const writeHeader = async (writer: PdfWriter, t: Translate, issuer: PdfIssuer, title: string, status?: string): Promise<void> => {
  const brand = hexColor(issuer.color);
  writer.fill(0, PAGE.height - 8, PAGE.width, 8, brand);
  const top = writer.y;
  if (issuer.logo) await writer.image(issuer.logo, { right: RIGHT, top: top + 10, width: 130, height: 60 });
  writer.y -= 4;
  writer.paragraph(issuer.name, LEFT, 330, { size: 16, bold: true });
  for (const line of compact([issuer.address, compact([issuer.email, issuer.phone]).join("  ·  "), issuer.taxId ? `${t("pdf.taxId")}: ${issuer.taxId}` : null])) {
    writer.paragraph(line, LEFT, 330, { size: 9, color: MUTED });
  }
  writer.y = Math.min(writer.y, top - 62) - 18;
  writer.text(title.toUpperCase(), LEFT, { size: 20, bold: true, color: brand });
  if (status) writer.text(status.toUpperCase(), RIGHT, { size: 11, bold: true, color: brand, align: "right" });
  writer.y -= 28;
};

/** The recipient on the left and dates or references on the right, side by side. */
export const writeRecipient = (
  writer: PdfWriter,
  t: Translate,
  recipient: PdfRecipient,
  facts: Array<{ label: string; value: string }>,
  recipientLabel = t("pdf.billTo"),
): void => {
  const top = writer.y;
  writer.text(recipientLabel, LEFT, { size: 9, color: MUTED });
  writer.y -= 15;
  writer.paragraph(recipient.name, LEFT, 240, { size: 11, bold: true });
  for (const line of compact([
    recipient.company === recipient.name ? null : recipient.company,
    recipient.address,
    recipient.email,
    recipient.taxId ? `${t("pdf.taxId")}: ${recipient.taxId}` : null,
  ])) {
    writer.paragraph(line, LEFT, 240, { size: 9, color: MUTED });
  }
  let y = top;
  for (const { label, value } of facts) {
    writer.text(label, 340, { size: 9, color: MUTED }, y);
    writer.text(value, RIGHT, { size: 10, bold: true, align: "right" }, y);
    y -= 16;
  }
  writer.y = Math.min(writer.y, y) - 16;
};
