import type { ReactNode } from "react";

import { Report } from "@/components/art/vignettes";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Section";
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
export const ReportIntro = ({ children }: { children: ReactNode }) => <p className="max-w-[68ch] pt-5 text-muted">{children}</p>;

/** The first is what the report is about, so it is the large one. */
export type ReportFigure = { label: string; value: string; note?: string };

export const Figures = ({ figures }: { figures: ReportFigure[] }) => (
  <dl className="flex flex-wrap items-end gap-x-14 gap-y-5 pb-10 pt-6">
    {figures.map(({ label, value, note }, index) => (
      <div key={label}>
        <dt className="type-label">{label}</dt>
        <dd className={index === 0 ? "type-figure mt-1" : "mt-0.5 text-2xl font-bold tabular-nums font-narrow"}>{value}</dd>
        {note ? <dd className="type-label mt-1 max-w-[32ch]">{note}</dd> : null}
      </div>
    ))}
  </dl>
);

export const SectionTitle = ({ title, description }: { title: string; description?: string }) => (
  <div className="mt-10 border-t-2 border-primary-ink pb-3 pt-2.5 first:mt-0">
    <h2 className="text-lg">{title}</h2>
    {description ? <p className="type-label mt-0.5">{description}</p> : null}
  </div>
);

/** A report without a single amount in it. */
export const NothingToReport = ({ t, description }: { t: Translate; description: string }) => (
  <EmptyState
    className="mt-6"
    art={<Report />}
    title={t("reports.empty")}
    description={description}
    action={
      <ButtonLink href="/app/invoices" variant="secondary">
        {t("lists.toInvoices")}
      </ButtonLink>
    }
  />
);

export const NothingInPeriod = ({ t, format, scope, request: { period } }: ReportContext) => (
  <NothingToReport t={t} description={t("reports.emptyPeriod", { currency: scope.currency, from: format.calendarDate(period.from), to: format.calendarDate(period.to) })} />
);

export const totalRowClass = "border-b-0 border-t-2 border-primary-ink font-bold hover:bg-transparent [&>th]:border-b-0 [&>th]:text-sm [&>th]:font-semibold [&>th]:text-text";
