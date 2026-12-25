import type { ReactNode } from "react";

import { Changing } from "@/components/motion/Changing";
import type { LineInput } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";

import { DocumentLines } from "./DocumentLines";
import { TotalsList, type DocumentTotals } from "./TotalsList";

type DocumentBodyProps = {
  /** What the large amount is: "Total", "Balance due". */
  label: string;
  amount: number;
  items: LineInput[];
  totals: DocumentTotals;
  /** Next to the amount. */
  stamp?: ReactNode;
};

/** A priced document as it is read: the amount, the lines in their grid, the totals below. */
export const DocumentBody = ({ label, amount, items, totals, stamp }: DocumentBodyProps) => (
  <div>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-3 gap-y-6 sm:gap-x-6">
      <dl>
        <dt className="type-label">{label}</dt>
        <dd className="type-figure mt-1">
          <Changing value={amount}>{formatMoney(amount, totals.currency)}</Changing>
        </dd>
      </dl>
      {stamp}
    </div>
    <DocumentLines items={items} currency={totals.currency} />
    <TotalsList className="ml-auto mt-4 w-full max-w-xs" document={totals} />
  </div>
);
