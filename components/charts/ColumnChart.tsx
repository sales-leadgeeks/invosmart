"use client";

import { useState, type KeyboardEvent } from "react";

import { chartScale } from "@/lib/chart-scale";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { formatMoney, toMajorUnits } from "@/lib/money";

export type ColumnGroup = {
  key: string;
  /** Below the column. */
  label: string;
  /** In the readout. */
  title: string;
  /** Minor units, one per series. */
  values: number[];
};

type ColumnChartProps = {
  title: string;
  /** At most two. */
  series: string[];
  groups: ColumnGroup[];
  currency: string;
};

const SERIES_COLORS = ["bg-series-1", "bg-series-2"];
const MAX_LABELS = 12;

/**
 * Columns per period. Point at one, or focus the chart and use the arrow keys,
 * to read its exact amounts; the page also lists them in a table.
 */
export function ColumnChart({ title, series, groups, currency }: ColumnChartProps) {
  const { format } = useTranslation();
  const [active, setActive] = useState<number | null>(null);
  const { min, max, ticks } = chartScale(groups.flatMap(({ values }) => values));
  const position = (value: number) => ((value - min) / (max - min)) * 100;
  const zero = position(0);
  const labelStep = Math.ceil(groups.length / MAX_LABELS);
  const current = active === null ? null : groups[active];

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive((index) => Math.min(groups.length - 1, Math.max(0, (index ?? 0) + step)));
  };

  return (
    <figure className="m-0">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <span className="text-sm font-medium">
          {title} <span className="font-normal text-muted">({currency})</span>
        </span>
        {series.length > 1 ? (
          <span className="flex flex-wrap gap-4 text-xs text-muted">
            {series.map((name, index) => (
              <span key={name} className="flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-sm", SERIES_COLORS[index])} aria-hidden />
                {name}
              </span>
            ))}
          </span>
        ) : null}
      </figcaption>
      <div className="flex gap-2">
        <div className="relative h-48 w-12 shrink-0 text-right text-xs tabular-nums text-muted" aria-hidden>
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 whitespace-nowrap leading-none" style={{ bottom: `${position(tick)}%` }}>
              {format.compact(toMajorUnits(tick, currency))}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="group"
            aria-label={title}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onFocus={() => setActive((index) => index ?? groups.length - 1)}
            onBlur={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
            className="relative h-48 rounded"
          >
            {ticks.map((tick) => (
              <span key={tick} className={cn("absolute inset-x-0 border-t", tick === 0 ? "border-muted/60" : "border-line/60")} style={{ bottom: `${position(tick)}%` }} aria-hidden />
            ))}
            <div className="absolute inset-0 flex" aria-hidden>
              {groups.map((group, index) => (
                <div key={group.key} onPointerEnter={() => setActive(index)} className={cn("h-full min-w-0 flex-1 rounded", index === active && "bg-overlay/8")}>
                  <div className="flex h-full justify-center gap-0.5 px-[8%]">
                    {group.values.map((value, seriesIndex) => (
                      <div key={series[seriesIndex]} className="relative h-full max-w-6 flex-1">
                        {value === 0 ? null : (
                          <span
                            className={cn("absolute inset-x-0 min-h-px", SERIES_COLORS[seriesIndex], value > 0 ? "rounded-t" : "rounded-b")}
                            style={{ bottom: `${Math.min(zero, position(value))}%`, height: `${Math.abs(position(value) - zero)}%` }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {current && active !== null ? (
              <div
                className={cn(
                  "pointer-events-none absolute top-1 z-10 rounded-lg border border-line bg-raised px-3 py-2 text-xs shadow-xl",
                  active < groups.length / 2 ? "right-1" : "left-1",
                )}
              >
                <p className="text-muted">{current.title}</p>
                {current.values.map((value, index) => (
                  <p key={series[index]} className="mt-1 flex items-center gap-2 whitespace-nowrap">
                    <span className={cn("h-0.5 w-3 rounded-full", SERIES_COLORS[index])} aria-hidden />
                    <span className="font-semibold tabular-nums">{formatMoney(value, currency)}</span>
                    <span className="text-muted">{series[index]}</span>
                  </p>
                ))}
              </div>
            ) : null}
            <p className="sr-only" aria-live="polite">
              {current ? `${current.title}: ${current.values.map((value, index) => `${series[index]} ${formatMoney(value, currency)}`).join(", ")}` : ""}
            </p>
          </div>
          <div className="mt-2 flex text-xs text-muted" aria-hidden>
            {groups.map(({ key, label }, index) => (
              <span
                key={key}
                className={cn("flex min-w-0 flex-1 justify-center whitespace-nowrap leading-tight", index % labelStep !== 0 && "invisible", groups.length / labelStep > 6 && index % (labelStep * 2) !== 0 && "max-sm:invisible")}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
