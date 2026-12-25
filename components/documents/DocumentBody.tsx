import type { ReactNode } from "react";

import { Changing } from "@/components/motion/Changing";
import { AmountCard } from "@/components/ui/AmountCard";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { Section } from "@/components/ui/Section";
import { Tube } from "@/components/ui/Tube";
import type { LineInput } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";

import { DocumentLines } from "./DocumentLines";
import { TotalsList, type DocumentTotals } from "./TotalsList";

type SettledProps = { label: ReactNode; amount: number; total: number; currency: string };

/** How much of an amount has arrived already, for the glass of its card. */
export const Settled = ({ label, amount, total, currency }: SettledProps) => (
  <dl className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2">
    <dt className="font-semibold">{label}</dt>
    <dd className="text-xl font-bold font-narrow">
      <MoneyTotals totals={[{ currency, amount }]} />
    </dd>
    <dd aria-hidden className="col-span-full">
      <Tube share={amount / total} />
    </dd>
  </dl>
);

type DocumentBodyProps = {
  /** What the large amount is: "Total", "Balance due". */
  label: string;
  amount: number;
  items: LineInput[];
  totals: DocumentTotals;
  /** Next to the amount. */
  stamp?: ReactNode;
  /** In the glass below the amount. */
  settled?: ReactNode;
};

/** A priced document as it is read: the amount, then the lines in their well and the totals below. */
export const DocumentBody = ({ label, amount, items, totals, stamp, settled }: DocumentBodyProps) => (
  <>
    <AmountCard label={label} value={formatMoney(amount, totals.currency)} figure={<Changing value={amount}>{formatMoney(amount, totals.currency)}</Changing>} aside={stamp}>
      {settled}
    </AmountCard>
    <Section>
      <DocumentLines items={items} currency={totals.currency} />
      <TotalsList className="ml-auto mt-5 w-full max-w-xs sm:px-1" document={totals} />
    </Section>
  </>
);
