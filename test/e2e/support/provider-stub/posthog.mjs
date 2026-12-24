// PostHog's query API (POST /api/projects/{id}/query/), as lib/monitoring/performance.ts
// uses it. Rows follow the column order of each query; the app names its queries.
const HOUR = 3_600;

const ROUTES = [
  // route, page loads, then p50 and p95 of LCP, INP and FCP
  ["/app/invoices/[id]", 412, 2_100, 4_350, 120, 310, 1_050, 2_200],
  ["/help", 240, 1_900, 3_600, 60, 140, 900, 1_800],
  ["/", 1_830, 1_200, 2_150, 40, 95, 640, 1_190],
];

const API_ROUTES = [
  ["GET", "/api/invoices/[id]/pdf", 96, 720, 1_280, 1],
  ["GET", "/api/invoices", 884, 210, 412, 0],
];

const trend = () => {
  const now = Math.floor(Date.now() / 1_000 / HOUR);
  return Array.from({ length: 24 }, (_, index) => {
    const wave = Math.round(150 * Math.sin(index / 3));
    return [String(now - 23 + index), 100, 1_500 + wave, 3_000 + 2 * wave, 80, 190, 800, 1_500];
  });
};

/** /help became slower after its change, everything else faster. */
const comparison = (route) => (route === "/help" ? [[300, 280, 3_000, 3_900, 120, 150]] : [[300, 280, 4_000, 3_000, 300, 240]]);

const RESULTS = {
  "invosmart route vitals": () => ROUTES,
  "invosmart vitals trend": trend,
  "invosmart api latency": () => API_ROUTES,
  "invosmart route comparison": ({ values }) => comparison(values?.route),
};

/** The answer to one query, or null when the app sends one this stub does not know. */
export const answerQuery = (body) => {
  if (body?.query?.kind !== "HogQLQuery" || typeof body.query.query !== "string") return null;
  const results = RESULTS[body.name]?.(body.query);
  return results ? { results, columns: [], types: [] } : null;
};
