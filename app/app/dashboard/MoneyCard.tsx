import Link from "next/link";
import type { CSSProperties } from "react";

import { GlossyNota } from "@/components/art/GlossyNota";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { Tube } from "@/components/ui/Tube";
import { getI18n } from "@/lib/i18n/server";
import { formatMoney, type MoneyTotal } from "@/lib/money";

type MoneyCardProps = {
  outstanding: MoneyTotal[];
  overdue: MoneyTotal[];
  /** The currency of the workspace: large, and the one that the tubes show. */
  currency: string;
  /** Said here when the panel next to it is about something else. */
  allOnTime: boolean;
};

const amountIn = (totals: MoneyTotal[], currency: string) => totals.find((total) => total.currency === currency)?.amount ?? 0;

/** What is still to come, on the one colored card, and what of it is late in the glass on top. */
export async function MoneyCard({ outstanding, overdue, currency, allOnTime }: MoneyCardProps) {
  const { t } = await getI18n();
  const [open, late] = [amountIn(outstanding, currency), amountIn(overdue, currency)];
  const others = outstanding.filter((total) => total.currency !== currency);
  const notDue = outstanding.map((total) => ({ ...total, amount: total.amount - amountIn(overdue, total.currency) })).filter(({ amount }) => amount > 0);
  const figure = formatMoney(open, currency);
  return (
    <div className="relative">
      <section aria-label={t("dashboard.outstanding")} className="ls-color p-2.5 sm:p-3">
        <span aria-hidden className="desk-sheen" />
        <dl className="@container px-4 pb-6 pt-11 sm:px-6 sm:pb-10 sm:pt-20">
          <dt className="font-semibold">
            <Link href="/app/reports" className="ink-link">
              {t("dashboard.outstanding")}
            </Link>
          </dt>
          <dd className="mt-2">
            <p className="fit-figure [--most:5.75rem]" style={{ "--chars": figure.length } as CSSProperties} data-count={open} data-currency={currency}>
              {figure}
            </p>
            {others.map((total) => (
              <p key={total.currency} className="mt-2 text-2xl font-bold tabular-nums font-narrow">
                {formatMoney(total.amount, total.currency)}
              </p>
            ))}
          </dd>
        </dl>
        <div className="ls-glass p-3.5 sm:p-5">
          <dl className="grid grid-cols-1 gap-4">
            {(
              [
                ["overdue", overdue, late],
                ["notDue", notDue, open - late],
              ] as const
            ).map(([key, totals, amount]) => (
              <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 gap-y-2">
                <dt className="pt-0.5 font-semibold">
                  {key === "overdue" ? (
                    <Link href="/app/invoices?status=OVERDUE" className="ink-link text-danger">
                      {t("dashboard.overdue")}
                    </Link>
                  ) : (
                    t("dashboard.notDue")
                  )}
                </dt>
                <dd className="text-right text-xl font-bold font-narrow">
                  <MoneyTotals totals={totals} emptyCurrency={currency} counted={currency} />
                </dd>
                <dd aria-hidden className="col-span-full">
                  <Tube share={open > 0 ? amount / open : 0} tone={key === "overdue" ? "danger" : undefined} />
                </dd>
              </div>
            ))}
          </dl>
          {allOnTime ? <p className="mt-4 font-medium">{t("dashboard.nothingOverdue")}</p> : null}
        </div>
      </section>
      <GlossyNota className="desk-object pointer-events-none absolute -top-14 right-1 w-32 sm:-top-20 sm:right-4 sm:w-48" />
    </div>
  );
}
