import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/cn";
import { formatMoney, type MoneyTotal } from "@/lib/money";

type AmountCardProps = {
  label: ReactNode;
  /** Printed: "Rp 1.500.000". It becomes as large as the card allows. */
  value: string;
  /** Replaces the plain figure, for one that can change while it is looked at. */
  figure?: ReactNode;
  /** Below the figure: other currencies. */
  more?: ReactNode;
  /** Next to the figure: a stamp. */
  aside?: ReactNode;
  /** In the glass on the card: what the amount is made of. */
  children?: ReactNode;
  className?: string;
};

/** The amount that a page is about, on its one colored card (app/living-surface.css). */
export const AmountCard = ({ label, value, figure, more, aside, children, className }: AmountCardProps) => (
  <section className={cn("ls-color min-w-0 p-2.5 sm:p-3", className)}>
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5 px-3.5 py-6 sm:px-5 sm:py-8">
      <dl className="@container min-w-0 flex-1 basis-64">
        <dt className="font-semibold">{label}</dt>
        <dd className="mt-2">
          <p className="fit-figure" style={{ "--chars": Math.max(9, value.length) } as CSSProperties}>
            {figure ?? value}
          </p>
          {more}
        </dd>
      </dl>
      {aside}
    </div>
    {children ? <div className="ls-glass p-4 sm:p-5">{children}</div> : null}
  </section>
);

/** Totals per currency for the card: `first` large, the others below it, because currencies are never added. */
export const largeTotal = (totals: MoneyTotal[], first: string): { value: string; more: ReactNode } => {
  const main = totals.find(({ currency }) => currency === first) ?? totals[0] ?? { currency: first, amount: 0 };
  const others = totals.filter(({ currency }) => currency !== main.currency);
  return {
    value: formatMoney(main.amount, main.currency),
    more: others.map(({ currency, amount }) => (
      <span key={currency} className="mt-2 block text-2xl font-bold tabular-nums font-narrow">
        {formatMoney(amount, currency)}
      </span>
    )),
  };
};

/** Smaller figures side by side, in the glass of the card. */
export const GlassFacts = ({ items }: { items: Array<{ label: ReactNode; value: ReactNode; note?: ReactNode }> }) => (
  <dl className="flex flex-wrap gap-x-10 gap-y-4">
    {items.map(({ label, value, note }, index) => (
      <div key={index} className="min-w-0">
        <dt className="text-sm font-semibold">{label}</dt>
        <dd className="text-2xl font-bold tabular-nums font-narrow">{value}</dd>
        {note ? <dd className="mt-0.5 max-w-[34ch] text-xs">{note}</dd> : null}
      </div>
    ))}
  </dl>
);
