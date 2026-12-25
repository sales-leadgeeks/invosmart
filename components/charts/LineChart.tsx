"use client";

import { useState, type KeyboardEvent } from "react";

import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { chartScale } from "@/lib/chart-scale";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

/** `at` is an ISO time; null where nothing was measured, which leaves a gap. */
export type LinePoint = { at: string; values: Array<number | null> };

type LineChartProps = {
  title: string;
  /** At most two. */
  series: string[];
  points: LinePoint[];
  unit: "ms" | "points";
};

/** The same ink twice, so the two stay apart without color. */
const DASHES = [undefined, "2 5"];

const LineSample = ({ index }: { index: number }) => (
  <svg viewBox="0 0 18 2" className="h-0.5 w-[18px] shrink-0" aria-hidden>
    <path d="M1 1h16" className="stroke-primary-ink" strokeWidth={2} strokeLinecap="round" strokeDasharray={DASHES[index]} />
  </svg>
);

/** Separate pieces, so that a gap in the data stays a gap in the line. */
const segments = (points: LinePoint[], index: number, x: (point: number) => number, y: (value: number) => number): string[] => {
  const pieces: string[][] = [[]];
  points.forEach(({ values }, position) => {
    const value = values[index];
    if (value === null) pieces.push([]);
    else pieces.at(-1)!.push(`${x(position)},${y(value)}`);
  });
  return pieces.filter((piece) => piece.length > 0).map((piece) => (piece.length === 1 ? `${piece[0]} ${piece[0]}` : piece.join(" ")));
};

/**
 * One or two measures over time. Point at the chart, or focus it and use the
 * arrow keys, to read a moment exactly; the table below has every number.
 */
export function LineChart({ title, series, points, unit }: LineChartProps) {
  const { t, format } = useTranslation();
  const [active, setActive] = useState<number | null>(null);
  const { max, ticks } = chartScale(points.flatMap(({ values }) => values.filter((value) => value !== null)));
  const times = points.map(({ at }) => Date.parse(at));
  const [start, end] = [times[0], times.at(-1)!];
  const x = (position: number) => (start === end ? 50 : ((times[position] - start) / (end - start)) * 100);
  const y = (value: number) => 100 - (value / max) * 100;
  const print = (value: number | null) =>
    value === null ? t("operator.notMeasured") : unit === "ms" ? t("operator.ms", { value: format.number(Math.round(value)) }) : format.number(Math.round(value));
  const current = active === null ? null : points[active];

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive((index) => Math.min(points.length - 1, Math.max(0, (index ?? 0) + step)));
  };

  return (
    <figure className="m-0">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <span className="font-semibold">{title}</span>
        {series.length > 1 ? (
          <span className="flex flex-wrap gap-4 type-label">
            {series.map((name, index) => (
              <span key={name} className="flex items-center gap-1.5">
                <LineSample index={index} />
                {name}
              </span>
            ))}
          </span>
        ) : null}
      </figcaption>
      <div className="flex gap-2">
        <div className="relative h-44 w-12 shrink-0 text-right text-xs tabular-nums text-muted" aria-hidden>
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${100 - y(tick)}%` }}>
              {format.compact(tick)}
            </span>
          ))}
        </div>
        <div
          role="group"
          aria-label={title}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => setActive((index) => index ?? points.length - 1)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
          onPointerMove={({ currentTarget, clientX }) => {
            const { left, width } = currentTarget.getBoundingClientRect();
            const pointed = ((clientX - left) / width) * 100;
            setActive(points.reduce((nearest, _, position) => (Math.abs(x(position) - pointed) < Math.abs(x(nearest) - pointed) ? position : nearest), 0));
          }}
          className="relative h-44 min-w-0 flex-1"
        >
          {ticks.map((tick) => (
            <span key={tick} className={cn("absolute inset-x-0 border-t", tick === 0 ? "border-primary-ink" : "border-line/50")} style={{ bottom: `${100 - y(tick)}%` }} aria-hidden />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            {series.map((name, index) =>
              segments(points, index, x, y).map((piece) => (
                <polyline key={`${name} ${piece}`} points={piece} className="fill-none stroke-primary-ink" strokeDasharray={DASHES[index]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              )),
            )}
          </svg>
          {current && active !== null ? (
            <>
              <span className="absolute inset-y-0 w-px bg-primary-ink" style={{ left: `${x(active)}%` }} aria-hidden />
              {current.values.map((value, index) =>
                value === null ? null : (
                  <span
                    key={series[index]}
                    className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-ink bg-slip"
                    style={{ left: `${x(active)}%`, top: `${y(value)}%` }}
                    aria-hidden
                  />
                ),
              )}
              <div className={cn("pointer-events-none slip absolute top-1 z-10 px-3 py-2 text-xs", x(active) < 50 ? "right-1" : "left-1")}>
                <p className="text-muted">{format.dateTime(current.at)}</p>
                {current.values.map((value, index) => (
                  <p key={series[index]} className="mt-1 flex items-center gap-2 whitespace-nowrap">
                    <LineSample index={index} />
                    <span className="font-semibold tabular-nums">{print(value)}</span>
                    <span className="text-muted">{series[index]}</span>
                  </p>
                ))}
              </div>
            </>
          ) : null}
          <p className="sr-only" aria-live="polite">
            {current ? `${format.dateTime(current.at)}: ${current.values.map((value, index) => `${series[index]} ${print(value)}`).join(", ")}` : ""}
          </p>
        </div>
      </div>
      <div className="ml-14 mt-1.5 flex justify-between type-label" aria-hidden>
        <span>{format.dateTime(points[0].at)}</span>
        {points.length > 1 ? <span>{format.dateTime(points.at(-1)!.at)}</span> : null}
      </div>
      <details className="mt-3 text-sm">
        <summary className="ink-link w-fit cursor-pointer">{t("operator.showNumbers")}</summary>
        <div className="mt-2 max-h-72 overflow-y-auto border-y border-line">
          <Table label={title}>
            <thead>
              <tr>
                <Th>{t("operator.moment")}</Th>
                {series.map((name) => (
                  <Th key={name} numeric>
                    {name}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.toReversed().map(({ at, values }) => (
                <Tr key={at}>
                  <Td className="whitespace-nowrap">{format.dateTime(at)}</Td>
                  {values.map((value, index) => (
                    <Td key={series[index]} numeric>
                      {print(value)}
                    </Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      </details>
    </figure>
  );
}
