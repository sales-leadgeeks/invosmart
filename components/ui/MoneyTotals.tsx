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
