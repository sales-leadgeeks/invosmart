import { toInstant } from "@/lib/dates";
import { createTranslator } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { documentLocale, documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { pdfIssuer, pdfRecipient } from "@/lib/invoices/pdf";
import { formatMoney } from "@/lib/money";
import { writeHeader, writeRecipient } from "@/lib/pdf/header";
import { hexColor, INK, MUTED, PAGE, PdfWriter } from "@/lib/pdf/writer";

import type { PortalClient } from "./portal";
import type { Statement } from "./statement";

const LEFT = PAGE.margin;
const RIGHT = PAGE.width - PAGE.margin;
const COLUMNS = { date: LEFT, entry: LEFT + 85, amount: RIGHT - 105, balance: RIGHT };

/** A statement of account in the client's language. */
export const renderStatementPdf = async (client: PortalClient, statement: Statement): Promise<Uint8Array> => {
  const document = { ...client, client_rel: client };
  const locale = documentLocale(document);
  const timeZone = documentTimeZone(document);
  const t = createTranslator(locale);
  const format = createFormatter(locale, timeZone);
  const money = (amount: number) => formatMoney(amount, statement.currency);
  const issuer = await pdfIssuer(issuerOf(document));
  const period = `${format.date(toInstant(statement.from, timeZone))} – ${format.date(toInstant(statement.to, timeZone))}`;

  const heading = (writer: PdfWriter) => {
    writer.fill(LEFT - 6, writer.y - 6, RIGHT - LEFT + 12, 20, hexColor("#f1f5f9"));
    const style = { size: 9, bold: true, color: MUTED };
    writer.text(t("statement.date"), COLUMNS.date, style);
    writer.text(t("statement.entry"), COLUMNS.entry, style);
    writer.text(t("documents.amount"), COLUMNS.amount, { ...style, align: "right" });
    writer.text(t("statement.balance"), COLUMNS.balance, { ...style, align: "right" });
    writer.y -= 22;
  };
  const writer = await PdfWriter.create({
    font: issuer.font,
    title: `${t("statement.title")} ${client.name}`,
    author: issuer.name,
    lang: locale,
    onNewPage: heading,
  });
  await writeHeader(writer, t, issuer, t("statement.title"));
  writeRecipient(writer, t, pdfRecipient({ client: client.name, client_rel: client }), [
    { label: t("statement.period"), value: period },
    { label: t("documents.currency"), value: statement.currency },
    { label: t("statement.closing"), value: money(statement.closing) },
  ], t("statement.for"));

  heading(writer);
  const row = (date: string, entry: string, amount: string, balance: string, bold = false) => {
    writer.ensure(20);
    writer.text(date, COLUMNS.date, { color: MUTED });
    writer.text(entry, COLUMNS.entry, { bold });
    writer.text(amount, COLUMNS.amount, { align: "right" });
    writer.text(balance, COLUMNS.balance, { align: "right", bold, color: INK });
    writer.y -= 7;
    writer.rule();
    writer.y -= 14;
  };
  row("", t("statement.opening"), "", money(statement.opening), true);
  for (const entry of statement.entries) {
    row(format.date(entry.date), t(`statement.kinds.${entry.kind}`, { reference: entry.reference }), money(entry.amount), money(entry.balance));
  }
  row("", t("statement.closing"), "", money(statement.closing), true);
  return writer.finish((page, pages) => t("pdf.footer", { date: format.dateTime(new Date()), page, pages }));
};
