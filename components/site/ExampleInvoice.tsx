import { Badge, Card } from "@/components/ui/Card";
import { getI18n } from "@/lib/i18n/server";
import { calculateInvoice, formatRate, type LineInput } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";
import { PPN_DEFAULT } from "@/lib/tax-defaults";

/** A made-up invoice for the landing page, calculated by the same code as a real one. */
export async function ExampleInvoice() {
  const { t } = await getI18n();
  const items: LineInput[] = [
    { name: t("landing.example.itemMenu"), qty: 1, price: 2_400_000 },
    { name: t("landing.example.itemPhotos"), qty: 8, price: 150_000, discount: { type: "PERCENT", value: 1_000 } },
  ];
  const amounts = calculateInvoice({ items, taxes: [PPN_DEFAULT] });
  const money = (amount: number) => formatMoney(amount, "IDR");
  const totals = [
    [t("invoices.subtotal"), money(amounts.subtotal)],
    ...amounts.taxes.map((tax) => [t("documents.taxLine", { name: tax.name, rate: formatRate(tax.rateBps) }), money(tax.amount)]),
  ];
  const history = [
    [t("invoices.timeline.EMAILED"), t("landing.example.sentOn")],
    [t("invoices.timeline.REMINDED"), t("landing.example.remindedOn")],
    [t("invoices.timeline.PAID"), t("landing.example.paidOn")],
  ];

  return (
    <Card aria-label={t("landing.example.label")} className="text-sm shadow-2xl shadow-black/20">
      <div className="flex items-start justify-between gap-4 border-b border-line p-5">
        <div>
          <p className="text-muted">{t("landing.example.issuer")}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">INV-202612-001</p>
          <p className="mt-1 text-muted">{t("landing.example.client")}</p>
          <p className="text-muted">{t("landing.example.due")}</p>
        </div>
        <Badge>{t("landing.example.badge")}</Badge>
      </div>
      <dl className="flex flex-col gap-2 p-5 tabular-nums">
        {items.map((item, index) => (
          <div key={item.name} className="flex justify-between gap-4">
            <dt>
              {item.name}
              <span className="block text-muted">
                {item.qty} × {money(item.price)}
                {item.discount ? ` −${formatRate(item.discount.value)}` : null}
              </span>
            </dt>
            <dd className="whitespace-nowrap">{money(amounts.lines[index])}</dd>
          </div>
        ))}
        {totals.map(([label, value], index) => (
          <div key={label} className={index === 0 ? "mt-2 flex justify-between gap-4 border-t border-line pt-4" : "flex justify-between gap-4"}>
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 text-lg font-semibold">
          <dt>{t("invoices.total")}</dt>
          <dd>{money(amounts.total)}</dd>
        </div>
      </dl>
      <ol className="border-t border-line p-5">
        {history.map(([event, date], index) => {
          const last = index === history.length - 1;
          return (
            <li key={event} className="relative flex justify-between gap-4 pb-4 pl-6 last:pb-0">
              {last ? null : <span aria-hidden className="absolute left-[3px] top-2 h-full w-px bg-line" />}
              <span aria-hidden className={`absolute left-0 top-1.5 size-[7px] rounded-full ${last ? "bg-success" : "bg-muted"}`} />
              <span className={last ? "font-medium text-success" : ""}>{event}</span>
              <span className="text-muted">{date}</span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
