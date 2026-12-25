"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { LoadingLine } from "@/components/layout/NavigationProgress";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { useTranslation } from "@/lib/i18n";
import { PERIOD_PRESETS, type Period } from "@/lib/reports/period";

type ReportFiltersProps = {
  currencies: string[];
  currency: string;
  /** Absent for reports about today. */
  period?: Period;
  /** Only for the profit report. */
  profit?: { basis: string; includeTax: boolean };
};

/** One row of choices above a report; they live in the URL, so the export and a shared link show the same. */
export function ReportFilters({ currencies, currency, period, profit }: ReportFiltersProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };

  if (!period && currencies.length < 2) return null;
  return (
    <div aria-busy={pending} className="flex flex-wrap items-start gap-2 pt-4">
      {pending ? <LoadingLine /> : null}
      {period ? (
        <>
          <SelectField
            label={t("reports.period.label")}
            value={period.preset}
            onChange={(event) =>
              update(event.target.value === "custom" ? { period: "custom", from: period.from, to: period.to } : { period: event.target.value, from: "", to: "" })
            }
          >
            {[...PERIOD_PRESETS, "custom" as const].map((preset) => (
              <option key={preset} value={preset}>
                {t(`reports.period.${preset}`)}
              </option>
            ))}
          </SelectField>
          {period.preset === "custom" ? <CustomPeriod key={`${period.from}/${period.to}`} period={period} onApply={(range) => update({ period: "custom", ...range })} /> : null}
        </>
      ) : null}
      {profit ? (
        <>
          <SelectField label={t("reports.profit.basis")} value={profit.basis} onChange={(event) => update({ basis: event.target.value })}>
            <option value="received">{t("reports.profit.bases.received")}</option>
            <option value="invoiced">{t("reports.profit.bases.invoiced")}</option>
          </SelectField>
          <SelectField label={t("reports.profit.tax")} value={profit.includeTax ? "included" : "excluded"} onChange={(event) => update({ tax: event.target.value })}>
            <option value="excluded">{t("reports.profit.taxExcluded")}</option>
            <option value="included">{t("reports.profit.taxIncluded")}</option>
          </SelectField>
        </>
      ) : null}
      {currencies.length > 1 ? (
        <SelectField label={t("reports.currency")} value={currency} onChange={(event) => update({ currency: event.target.value })}>
          {currencies.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </SelectField>
      ) : null}
    </div>
  );
}

function CustomPeriod({ period, onApply }: { period: Period; onApply: (range: { from: string; to: string }) => void }) {
  const { t } = useTranslation();
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const invalid = Boolean(from && to && from > to);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (from && to && !invalid) onApply({ from, to });
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-start gap-2">
      <TextField label={t("reports.period.from")} type="date" required value={from} error={invalid ? t("reports.period.invalid") : null} onChange={(event) => setFrom(event.target.value)} />
      <TextField label={t("reports.period.to")} type="date" required value={to} onChange={(event) => setTo(event.target.value)} />
      <Button type="submit" variant="secondary" className="min-h-[3.25rem]">
        {t("reports.period.apply")}
      </Button>
    </form>
  );
}
