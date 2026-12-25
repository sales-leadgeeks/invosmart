"use client";

import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { formatRate, type TaxLine } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";

export type DocumentTotals = {
  currency: string;
  subtotal: number;
  discount: number;
  total: number;
  taxes: TaxLine[];
  taxInclusive: boolean;
  /** Shown under the total once something was paid or credited. */
  settlement?: { paid: number; credited: number; balance: number };
};

/** Subtotal, discount, each tax and the total, for editors and detail views. */
export function TotalsList({ document, className }: { document: DocumentTotals; className?: string }) {
  const { t } = useTranslation();
  const { settlement } = document;
  const money = (amount: number) => formatMoney(amount, document.currency);
  const row = (key: string, label: string, value: string, strong = false) => (
    <div key={key} className={cn("flex items-baseline justify-between gap-4", strong ? "mt-1 border-t border-line pt-2.5 text-2xl font-bold font-narrow" : null)}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
  return (
    <dl className={cn("flex flex-col gap-1.5", className)}>
      {row("subtotal", t("invoices.subtotal"), money(document.subtotal))}
      {document.discount > 0 ? row("discount", t("documents.discount"), `-${money(document.discount)}`) : null}
      {document.taxes.map((tax) =>
        row(
          `${tax.rateBps}:${tax.name}`,
          t(document.taxInclusive ? "documents.taxIncluded" : "documents.taxLine", { name: tax.name, rate: formatRate(tax.rateBps) }),
          money(tax.amount),
        ),
      )}
      {row("total", t("invoices.total"), money(document.total), true)}
      {settlement && settlement.paid > 0 ? row("paid", t("invoices.paid"), `-${money(settlement.paid)}`) : null}
      {settlement && settlement.credited > 0 ? row("credited", t("invoices.credited"), `-${money(settlement.credited)}`) : null}
      {settlement && settlement.paid + settlement.credited > 0 ? row("balance", t("invoices.balanceDue"), money(settlement.balance), true) : null}
    </dl>
  );
}
