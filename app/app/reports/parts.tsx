import type { ReactNode } from "react";

import { Report } from "@/components/art/vignettes";
import { ShareBar } from "@/components/charts/ShareBar";
import { AmountCard, GlassFacts } from "@/components/ui/AmountCard";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, Section, SectionHeader } from "@/components/ui/Section";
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
export const ReportIntro = ({ children }: { children: ReactNode }) => <p className="max-w-[68ch] px-1 pt-5 text-muted">{children}</p>;

/** The first is what the report is about, so it has the colored card; the others lie in the glass on it. */
export type ReportFigure = { label: string; value: string; note?: string };

export const Figures = ({ figures: [main, ...rest] }: { figures: ReportFigure[] }) => (
  <AmountCard label={main.label} value={main.value}>
    {rest.length > 0 ? <GlassFacts items={rest} /> : null}
  </AmountCard>
);

/** The parts of a report below each other. */
export const ReportParts = ({ children }: { children: ReactNode }) => <div className="mt-7 flex min-w-0 flex-col gap-7">{children}</div>;

export const ReportPart = ({ title, description, children }: { title: string; description?: string; children?: ReactNode }) => (
  <Section>
    <SectionHeader title={title} description={description} className={children ? undefined : "pb-0!"} />
    {children}
  </Section>
);

/** One amount next to its share of the largest or of all. */
export const ShareList = ({ rows }: { rows: Array<{ key: string; label: string; amount: string; share: number }> }) => (
  <ul className="ls-well flex flex-col gap-4 p-4 sm:p-5">
    {rows.map(({ key, label, amount, share }) => (
      <li key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1.5 text-sm sm:grid-cols-[13rem_minmax(0,1fr)_9rem]">
        <span className="truncate">{label}</span>
        <span className="text-right font-semibold tabular-nums sm:order-last">{amount}</span>
        <span className="col-span-2 sm:col-span-1">
          <ShareBar share={share} />
        </span>
      </li>
    ))}
  </ul>
);

/** A report without a single amount in it. */
export const NothingToReport = ({ t, description }: { t: Translate; description: string }) => (
  <EmptyState
    className="mt-7"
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

export const totalRowClass = "border-t border-edge font-bold hover:bg-transparent [&>th]:border-b-0 [&>th]:text-sm [&>th]:font-semibold [&>th]:text-text";
