import type { ReactNode } from "react";

import { EmptyState } from "@/components/ui/Card";
import type { CalendarDate } from "@/lib/dates";
import type { DbTx } from "@/lib/db";
import type { Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";
import type { ReportRequest } from "@/lib/reports/request";
import type { ReportDb, ReportScope } from "@/lib/reports/sql";

export type ReportContext = {
  db: ReportDb & Pick<DbTx, "expense" | "expenseCategory">;
  scope: ReportScope;
  today: CalendarDate;
  request: ReportRequest;
  t: Translate;
  format: Formatter;
};

/** What the report counts and on which date; every report starts with it. */
export const ReportIntro = ({ children }: { children: ReactNode }) => <p className="max-w-3xl px-4 pt-4 text-sm text-muted sm:px-5">{children}</p>;

export type Tile = { label: string; value: string; note?: string };

export const Tiles = ({ tiles }: { tiles: Tile[] }) => (
  <dl className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-3 sm:px-5">
    {tiles.map(({ label, value, note }) => (
      <div key={label}>
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="mt-0.5 text-xl font-semibold">{value}</dd>
        {note ? <dd className="mt-0.5 text-xs text-muted">{note}</dd> : null}
      </div>
    ))}
  </dl>
);

export const SectionTitle = ({ title, description }: { title: string; description?: string }) => (
  <div className="border-t border-line px-4 pb-2 pt-4 sm:px-5">
    <h2 className="text-base">{title}</h2>
    {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
  </div>
);

export const NothingInPeriod = ({ t, format, scope, request: { period } }: ReportContext) => (
  <EmptyState
    title={t("reports.empty")}
    description={t("reports.emptyPeriod", { currency: scope.currency, from: format.calendarDate(period.from), to: format.calendarDate(period.to) })}
  />
);

export const totalRowClass = "border-t border-line font-semibold hover:bg-transparent [&>th]:border-b-0 [&>th]:text-sm [&>th]:font-semibold [&>th]:text-text";
