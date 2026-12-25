import { DEFAULT_CURRENCY, formatMoney, type MoneyTotal } from "@/lib/money";

type MoneyTotalsProps = {
  totals: MoneyTotal[];
  /** Currency of the zero shown when there is nothing to total. */
  emptyCurrency?: string;
  className?: string;
};

/** One line per currency: amounts in different currencies are never added up. */
export const MoneyTotals = ({ totals, emptyCurrency = DEFAULT_CURRENCY, className }: MoneyTotalsProps) => {
  const lines = totals.length > 0 ? totals : [{ currency: emptyCurrency, amount: 0 }];
  return (
    <div className={className}>
      {lines.map(({ currency, amount }) => (
        <p key={currency} className="tabular-nums">
          {formatMoney(amount, currency)}
        </p>
      ))}
    </div>
  );
};

/** The amount a page is about: the currency of the workspace large, others below it. */
export const Figure = ({ totals, first }: { totals: MoneyTotal[]; first: string }) => {
  const main = totals.find(({ currency }) => currency === first) ?? totals[0] ?? { currency: first, amount: 0 };
  return (
    <>
      <p className="type-figure">{formatMoney(main.amount, main.currency)}</p>
      {totals
        .filter(({ currency }) => currency !== main.currency)
        .map(({ currency, amount }) => (
          <p key={currency} className="mt-1.5 text-xl font-bold tabular-nums [font-stretch:82%]">
            {formatMoney(amount, currency)}
          </p>
        ))}
    </>
  );
};
