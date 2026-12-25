"use client";

import { Button } from "@/components/ui/Button";
import { Badge, Notice, Section, SectionBody, SectionHeader, type Tone } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useTranslation, type MessageKey, type Translate } from "@/lib/i18n";
import type { ImportReport, Outcome, Problem } from "@/lib/import/report";
import { formatMoney } from "@/lib/money";

import type { ImportKind } from "./ImportWizard";

const TONES: Record<Outcome, Tone> = { new: "success", exists: "neutral", invalid: "danger" };

/** "Issue date "31/02" is not a date…"; a code of the invoice rules has its text under errors. */
const describeProblem = ({ code, field, params }: Problem, t: Translate): string => {
  const translate = t as (key: string, params?: Record<string, string>) => string;
  const own = translate(`imports.problems.${code}`, params);
  const text = own === `imports.problems.${code}` ? translate(`errors.${code}`) : own;
  return field ? `${translate(`imports.fields.${field}`)} ${text}` : text;
};

const rowRange = (rows: number[]) => (rows.length > 1 && rows.at(-1)! - rows[0] === rows.length - 1 ? `${rows[0]}–${rows.at(-1)}` : rows.slice(0, 5).join(", "));

type ImportResultsProps = { kind: ImportKind; report: ImportReport; error: string | null; importing: boolean; progress: number; onImport: () => void };

/** What the import would do, row by row, and the button that does it. */
export function ImportResults({ kind, report: { counts, items }, error, importing, progress, onImport }: ImportResultsProps) {
  const { t, format } = useTranslation();
  const total = counts.new + counts.exists + counts.invalid;
  return (
    <Section>
      <SectionHeader title={t("imports.check.title")} description={t("imports.check.description")} />
      <div role="status">
        <dl className="flex flex-wrap gap-x-14 gap-y-4 pb-8 pt-4">
        {(["new", "exists", "invalid"] as const).map((outcome) => (
          <div key={outcome}>
            <dt className="type-label">{t(`imports.check.${outcome}`)}</dt>
            <dd className="mt-0.5 text-3xl font-bold tabular-nums [font-stretch:80%]">{format.number(counts[outcome])}</dd>
          </div>
        ))}
        </dl>
      </div>
      <Table label={t("imports.check.title")}>
        <thead>
          <tr>
            <Th>{t("imports.check.rows")}</Th>
            <Th>{t(kind === "clients" ? "imports.fields.name" : "imports.fields.number")}</Th>
            {kind === "invoices" ? (
              <>
                <Th className="max-sm:hidden">{t("imports.fields.client")}</Th>
                <Th numeric className="max-sm:hidden">{t("imports.fields.total")}</Th>
              </>
            ) : null}
            <Th>{t("imports.check.result")}</Th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ rows, label, outcome, problems, warnings, invoice }) => (
            <Tr key={`${rows[0]}:${label}`}>
              <Td className="whitespace-nowrap align-top tabular-nums">{rowRange(rows)}</Td>
              <Td className="max-w-32 truncate align-top font-medium sm:max-w-60">{label}</Td>
              {kind === "invoices" ? (
                <>
                  <Td className="max-w-48 truncate align-top max-sm:hidden">{invoice?.client ?? "–"}</Td>
                  <Td numeric className="whitespace-nowrap align-top max-sm:hidden">
                    {invoice ? formatMoney(invoice.total, invoice.currency) : "–"}
                  </Td>
                </>
              ) : null}
              <Td className="min-w-48">
                <Badge tone={TONES[outcome]}>{t(`imports.check.outcomes.${outcome}`)}</Badge>
                {invoice ? <span className="ml-2 text-sm text-muted">{t(`invoices.status.${invoice.status.toLowerCase()}` as MessageKey)}</span> : null}
                {[...problems, ...warnings].map((problem) => (
                  <p key={`${problem.field}:${problem.code}`} className="mt-1 text-sm text-muted">
                    {describeProblem(problem, t)}
                  </p>
                ))}
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <SectionBody className="flex flex-col gap-4">
        {items.length < total ? <p className="text-sm text-muted">{t("imports.check.shown")}</p> : null}
        {counts.new === 0 ? <Notice tone="info">{t("imports.check.nothingNew")}</Notice> : counts.invalid > 0 ? <Notice tone="warning">{t("imports.check.partial")}</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <div className="flex flex-row-reverse flex-wrap items-center justify-end gap-3">
          {importing ? (
            <p className="text-sm text-muted tabular-nums" role="status">
              {t("imports.check.progress", { done: format.number(progress), total: format.number(counts.new) })}
            </p>
          ) : null}
          <Button loading={importing} disabled={counts.new === 0} onClick={onImport}>
            {t(`imports.${kind}.submit`, { count: format.number(counts.new) })}
          </Button>
        </div>
      </SectionBody>
    </Section>
  );
}
