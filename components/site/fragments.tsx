import { Mark } from "@/components/ui/Mark";
import type { Translate } from "@/lib/i18n/core";
import { calculateInvoice, formatRate } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";
import { PPN_DEFAULT } from "@/lib/tax-defaults";

import { EXAMPLE } from "./example";

/** What happened to the example invoice, as the history of a real one says it. */
export const ExampleHistory = ({ t }: { t: Translate }) => (
  <ol className="mt-10 max-w-xs">
    {[
      [t("invoices.timeline.EMAILED"), t("landing.example.sentOn")],
      [t("invoices.timeline.REMINDED"), t("landing.example.remindedOn")],
      [t("invoices.timeline.PAID"), t("landing.example.paidOn")],
    ].map(([event, date], index, all) => (
      <li key={event} className={`flex items-center gap-2.5 border-t border-line py-2.5 last:border-b ${index === all.length - 1 ? "font-bold text-success" : ""}`}>
        <Mark share={index === all.length - 1 ? 1 : 0} />
        <span className="flex-1">{event}</span>
        <span className="tabular-nums">{date}</span>
      </li>
    ))}
  </ol>
);

/** The example invoice as a line of the tax report, calculated by the same code. */
export const ExampleTax = ({ t }: { t: Translate }) => {
  const amounts = calculateInvoice({ items: EXAMPLE.map(({ qty, price, discountBps }) => ({ name: "", qty, price, discount: discountBps ? { type: "PERCENT" as const, value: discountBps } : null })), taxes: [PPN_DEFAULT] });
  const money = (amount: number) => formatMoney(amount, "IDR");
  return (
    <dl className="mt-10 max-w-xs tabular-nums">
      {[
        [t("invoices.number"), "INV-202612-001"],
        [t("invoices.subtotal"), money(amounts.subtotal)],
        [t("documents.taxLine", { name: PPN_DEFAULT.name, rate: formatRate(PPN_DEFAULT.rateBps) }), money(amounts.taxes[0].amount)],
      ].map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 border-t border-line py-2.5 last:border-b">
          <dt className="type-label self-center">{label}</dt>
          <dd className="font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
};
