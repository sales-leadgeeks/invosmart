import { z } from "zod";

import { queryPosthog } from "./posthog-query";

/**
 * What visitors measured: the `web_vital` events of lib/rum.ts and the
 * `api_latency` events of middleware/withTiming.ts, aggregated by PostHog.
 * All times are milliseconds.
 */
export const PERFORMANCE_RANGES = { "24h": 24, "48h": 48, "7d": 168 } as const;
export type PerformanceRange = keyof typeof PERFORMANCE_RANGES;

export const parsePerformanceRange = (value: string | undefined): PerformanceRange =>
  value && value in PERFORMANCE_RANGES ? (value as PerformanceRange) : "24h";

/** A quantile over no events comes back as null or NaN. */
const milliseconds = z.number().nullable().catch(null);
const count = z.coerce.number().int().min(0);

/** Record ids in paths would make every invoice its own route. */
const grouped = (property: string) =>
  `replaceRegexpAll(replaceRegexpAll(properties.${property}, '/c[a-z0-9]{24}', '/[id]'), '/[0-9a-f]{8}-[0-9a-f-]{27}', '/[id]')`;

const p = (level: number, metric: string) => `quantileIf(${level})(toFloat(properties.value), properties.metric_name = '${metric}')`;

const within = (hours: number) => `timestamp > now() - interval ${hours} hour`;

export type RoutePerformance = {
  route: string;
  samples: number;
  lcpP50: number | null;
  lcpP95: number | null;
  inpP50: number | null;
  inpP95: number | null;
  fcpP50: number | null;
  fcpP95: number | null;
};

const vitalsRow = z
  .tuple([z.string(), count, milliseconds, milliseconds, milliseconds, milliseconds, milliseconds, milliseconds])
  .transform(([key, samples, lcpP50, lcpP95, inpP50, inpP95, fcpP50, fcpP95]) => ({ key, samples, lcpP50, lcpP95, inpP50, inpP95, fcpP50, fcpP95 }));

const VITALS = `countIf(properties.metric_name = 'LCP'), ${["LCP", "INP", "FCP"].map((metric) => `${p(0.5, metric)}, ${p(0.95, metric)}`).join(", ")}`;

/** Slowest first. */
export const loadRoutePerformance = async (range: PerformanceRange): Promise<RoutePerformance[]> => {
  const rows = await queryPosthog(
    {
      name: "route vitals",
      sql: `select ${grouped("route")} as route, ${VITALS} from events where event = 'web_vital' and ${within(PERFORMANCE_RANGES[range])} group by route order by 4 desc limit 50`,
    },
    vitalsRow,
  );
  return rows.map(({ key, ...metrics }) => ({ route: key, ...metrics }));
};

export type VitalsPoint = Omit<RoutePerformance, "route"> & { at: string };

export const loadVitalsTrend = async (range: PerformanceRange): Promise<VitalsPoint[]> => {
  const hours = PERFORMANCE_RANGES[range];
  const bucket = Math.ceil(hours / 24) * 3_600;
  const rows = await queryPosthog(
    {
      name: "vitals trend",
      sql: `select toString(intDiv(toUnixTimestamp(timestamp), ${bucket})) as bucket, ${VITALS} from events where event = 'web_vital' and ${within(hours)} group by bucket order by bucket asc limit 100`,
    },
    vitalsRow,
  );
  return rows.map(({ key, ...metrics }) => ({ at: new Date(Number(key) * bucket * 1_000).toISOString(), ...metrics }));
};

export type ApiPerformance = { method: string; path: string; calls: number; p50: number | null; p95: number | null; failed: number };

const apiRow = z
  .tuple([z.string(), z.string(), count, milliseconds, milliseconds, count])
  .transform(([method, path, calls, p50, p95, failed]) => ({ method, path, calls, p50, p95, failed }));

export const loadApiPerformance = (range: PerformanceRange): Promise<ApiPerformance[]> =>
  queryPosthog(
    {
      name: "api latency",
      sql: `select properties.method as method, ${grouped("path")} as path, count() as calls, quantile(0.5)(toFloat(properties.value)), quantile(0.95)(toFloat(properties.value)) as p95, countIf(toFloat(properties.status) >= 500) from events where event = 'api_latency' and ${within(PERFORMANCE_RANGES[range])} group by method, path order by p95 desc limit 20`,
    },
    apiRow,
  );

export type RouteComparison = { samplesBefore: number; samplesAfter: number; lcpBefore: number | null; lcpAfter: number | null; inpBefore: number | null; inpAfter: number | null };

const comparisonRow = z
  .tuple([count, count, milliseconds, milliseconds, milliseconds, milliseconds])
  .transform(([samplesBefore, samplesAfter, lcpBefore, lcpAfter, inpBefore, inpAfter]) => ({ samplesBefore, samplesAfter, lcpBefore, lcpAfter, inpBefore, inpAfter }));

/** p95 of one route over the same time before and after `at`. */
export const compareRoute = async (route: string, at: Date, hours: number): Promise<RouteComparison> => {
  const moment = `toDateTime('${at.toISOString().slice(0, 19).replace("T", " ")}', 'UTC')`;
  const [before, after] = [`timestamp < ${moment}`, `timestamp >= ${moment}`];
  const samples = (side: string) => `countIf(properties.metric_name = 'LCP' and ${side})`;
  const p95 = (metric: string, side: string) => `quantileIf(0.95)(toFloat(properties.value), properties.metric_name = '${metric}' and ${side})`;
  const [row] = await queryPosthog(
    {
      name: "route comparison",
      values: { route },
      sql: `select ${samples(before)}, ${samples(after)}, ${p95("LCP", before)}, ${p95("LCP", after)}, ${p95("INP", before)}, ${p95("INP", after)} from events where event = 'web_vital' and ${grouped("route")} = {route} and timestamp >= ${moment} - interval ${hours} hour and timestamp < ${moment} + interval ${hours} hour`,
    },
    comparisonRow,
  );
  return row ?? { samplesBefore: 0, samplesAfter: 0, lcpBefore: null, lcpAfter: null, inpBefore: null, inpAfter: null };
};
