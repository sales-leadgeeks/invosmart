import type { Metadata } from "next";
import { Suspense } from "react";

import { LineChart } from "@/components/charts/LineChart";
import { StatusTabs } from "@/components/lists/StatusTabs";
import { NeedsPosthogNotice } from "@/components/operator/notices";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, Notice, PageHeader, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { SkeletonText } from "@/components/ui/Skeleton";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { getPerfToolsSampleRate } from "@/lib/devtools/access";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { DomainError } from "@/lib/errors";
import type { Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { firstParam, listHref, type SearchParams } from "@/lib/lists";
import {
  loadApiPerformance,
  loadRoutePerformance,
  loadVitalsTrend,
  parsePerformanceRange,
  PERFORMANCE_RANGES,
  type ApiPerformance,
  type PerformanceRange,
  type RoutePerformance,
  type VitalsPoint,
} from "@/lib/monitoring/performance";
import { isPerformanceDataConfigured } from "@/lib/monitoring/posthog-query";

const BASE_PATH = "/devtools/perf";

const METRICS = ["lcp", "inp", "fcp"] as const;
type Metric = (typeof METRICS)[number];

type Performance = { routes: RoutePerformance[]; trend: VitalsPoint[]; apis: ApiPerformance[] };

/** Null when PostHog did not answer; that is already in the log. */
const loadPerformance = async (range: PerformanceRange): Promise<Performance | null> => {
  try {
    const [routes, trend, apis] = await Promise.all([loadRoutePerformance(range), loadVitalsTrend(range), loadApiPerformance(range)]);
    return { routes, trend, apis };
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
};

const quantiles = (metric: Metric, row: Omit<RoutePerformance, "route">): [number | null, number | null] => [row[`${metric}P50`], row[`${metric}P95`]];

type MeasurementsProps = { range: PerformanceRange; metric: Metric; t: Translate; format: Formatter };

const Measurements = async ({ range, metric, t, format }: MeasurementsProps) => {
  const data = await loadPerformance(range);
  if (!data) {
    return (
      <Notice tone="danger" title={t("operator.loadFailed")} className="mb-4">
        {t("errors.PERFORMANCE_UNAVAILABLE")}
      </Notice>
    );
  }
  const { routes, trend, apis } = data;
  if (routes.length === 0) return <EmptyState title={t("operator.performance.empty")} description={t("operator.performance.emptyHint")} action={<ButtonLink href="/app/admin" variant="secondary">{t("operator.nav.overview")}</ButtonLink>} />;
  const milliseconds = (value: number | null) => (value === null ? "–" : t("operator.ms", { value: format.number(Math.round(value)) }));
  return (
    <>
      <SectionBody>
        <LineChart
          title={t("operator.performance.trend")}
          unit="ms"
          series={[t("operator.performance.median"), t("operator.performance.p95")]}
          points={trend.map((point) => ({ at: point.at, values: quantiles(metric, point) }))}
        />
      </SectionBody>
      <Table label={t("operator.performance.routes")} className="border-t border-line">
        <thead>
          <tr>
            <Th>{t("operator.performance.route")}</Th>
            <Th numeric>{t("operator.performance.samples")}</Th>
            <Th numeric>{t("operator.performance.median")}</Th>
            <Th numeric>{t("operator.performance.p95")}</Th>
          </tr>
        </thead>
        <tbody>
          {routes.map((row) => {
            const [median, p95] = quantiles(metric, row);
            return (
              <Tr key={row.route}>
                <Td className="min-w-44 break-all font-mono text-xs">{row.route}</Td>
                <Td numeric>{format.number(row.samples)}</Td>
                <Td numeric className="whitespace-nowrap">
                  {milliseconds(median)}
                </Td>
                <Td numeric className="whitespace-nowrap">
                  {milliseconds(p95)}
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
      {apis.length > 0 ? (
        <>
          <SectionHeader title={t("operator.performance.apis")} className="border-t" />
          <Table label={t("operator.performance.apis")}>
            <thead>
              <tr>
                <Th>{t("operator.performance.api")}</Th>
                <Th numeric>{t("operator.performance.calls")}</Th>
                <Th numeric>{t("operator.performance.failed")}</Th>
                <Th numeric>{t("operator.performance.median")}</Th>
                <Th numeric>{t("operator.performance.p95")}</Th>
              </tr>
            </thead>
            <tbody>
              {apis.map(({ method, path, calls, failed, p50, p95 }) => (
                <Tr key={`${method} ${path}`}>
                  <Td className="min-w-44 break-all font-mono text-xs">
                    {method} {path}
                  </Td>
                  <Td numeric>{format.number(calls)}</Td>
                  <Td numeric>{format.number(failed)}</Td>
                  <Td numeric className="whitespace-nowrap">
                    {milliseconds(p50)}
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    {milliseconds(p95)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </>
      ) : null}
    </>
  );
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.performance.title") };
}

export default async function PerformancePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format }, params] = await Promise.all([loadOperatorPage(), searchParams]);
  const configured = isPerformanceDataConfigured();
  const range = parsePerformanceRange(firstParam(params.range));
  const metric = METRICS.find((name) => name === firstParam(params.metric)) ?? "lcp";
  return (
    <>
      <PageHeader title={t("operator.performance.title")} description={t("operator.performance.description", { rate: format.percent(getPerfToolsSampleRate()) })} />
      {configured ? (
        <Section>
          <StatusTabs
            label={t("operator.performance.range")}
            tabs={(Object.keys(PERFORMANCE_RANGES) as PerformanceRange[]).map((name) => ({
              key: name,
              label: t(`operator.performance.ranges.${name}`),
              href: listHref(BASE_PATH, params, { range: name }),
              current: name === range,
            }))}
          />
          <StatusTabs
            label={t("operator.performance.metric")}
            tabs={METRICS.map((name) => ({
              key: name,
              label: t(`operator.performance.metrics.${name}`),
              href: listHref(BASE_PATH, params, { metric: name }),
              current: name === metric,
            }))}
          />
          {/* PostHog can take seconds. The key shows the placeholder again for another choice. */}
          <Suspense
            key={`${range} ${metric}`}
            fallback={
              <SectionBody aria-busy>
                <SkeletonText lines={12} />
              </SectionBody>
            }
          >
            <Measurements range={range} metric={metric} t={t} format={format} />
          </Suspense>
        </Section>
      ) : (
        <NeedsPosthogNotice t={t} />
      )}
    </>
  );
}
