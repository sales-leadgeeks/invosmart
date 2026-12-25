import { DEFAULT_CURRENCY, formatMoney, type MoneyTotal } from "@/lib/money";

type MoneyTotalsProps = {
  totals: MoneyTotal[];
  /** Currency of the zero shown when there is nothing to total. */
  emptyCurrency?: string;
  className?: string;
  /** The currency whose amount counts up in a scene (app/app/dashboard/Scene.tsx). */
  counted?: string;
};

const count = (amount: number, currency: string, counted?: string) => (currency === counted ? { "data-count": amount, "data-currency": currency } : {});

/** One line per currency: amounts in different currencies are never added up. */
export const MoneyTotals = ({ totals, emptyCurrency = DEFAULT_CURRENCY, className, counted }: MoneyTotalsProps) => {
  const lines = totals.length > 0 ? totals : [{ currency: emptyCurrency, amount: 0 }];
  return (
    <div className={className}>
      {lines.map(({ currency, amount }) => (
        <p key={currency} className="tabular-nums" {...count(amount, currency, counted)}>
          {formatMoney(amount, currency)}
        </p>
      ))}
    </div>
  );
};
