import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { sendOperatorAlert } from "@/lib/monitoring/operator-alerts";

// Relative paths are resolved against the deployed host (resolveTargetUrl).
// The deep health check pings the database; /api/invoices is not probed
// because it needs a session and a 401 would be counted as DOWN.
export const DEFAULT_ENDPOINTS = ["/api/health?db=1"];

/** The deployed app's origin: explicit app URL, then NextAuth URL, then the Vercel host. */
function resolveBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.NEXTAUTH_URL) return process.env.NEXTAUTH_URL;
  // VERCEL_URL is a bare host name without a scheme.
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export function resolveTargetUrl(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  const baseUrl = resolveBaseUrl().replace(/\/+$/, "");
  return `${baseUrl}${url.startsWith("/") ? "" : "/"}${url}`;
}

export type UptimeCheckResult = {
  id?: string;
  url: string;
  name: string;
  statusCode: number;
  latencyMs: number;
  status: "UP" | "DOWN";
  error: string | null;
  createdAt: Date;
};

export async function checkEndpoint(
  url: string,
  name?: string
): Promise<UptimeCheckResult> {
  const fullUrl = resolveTargetUrl(url);
  const endpointName = name || url;
  const startTime = performance.now();

  let statusCode = 0;
  let status: "UP" | "DOWN" = "DOWN";
  let errorMsg: string | null = null;

  try {
    const response = await fetch(fullUrl, {
      method: "GET",
      headers: {
        "User-Agent": "InvoSmart-Uptime-Monitor/1.0",
      },
      signal: AbortSignal.timeout(5000),
    });

    statusCode = response.status;
    if (statusCode === 200) {
      status = "UP";
      errorMsg = null;
    } else {
      status = "DOWN";
      errorMsg = `HTTP status ${statusCode}`;
    }
  } catch (err: unknown) {
    statusCode = 0;
    status = "DOWN";
    errorMsg = err instanceof Error ? err.message : String(err);
  }

  const latencyMs = Math.max(0, Math.round(performance.now() - startTime));
  const checkTime = new Date();

  let savedRecord: { id?: string } | null = null;
  try {
    savedRecord = await db.uptimeCheck.create({
      data: {
        url,
        name: endpointName,
        statusCode,
        latencyMs,
        status,
        error: errorMsg,
        createdAt: checkTime,
      },
    });
  } catch (error) {
    logger.error("Uptime check could not be saved", { error });
  }

  if (status === "DOWN") await sendOperatorAlert("An address is down", { address: url, status: statusCode || null, error: errorMsg });

  return {
    id: savedRecord?.id || undefined,
    url,
    name: endpointName,
    statusCode,
    latencyMs,
    status,
    error: errorMsg,
    createdAt: checkTime,
  };
}

/** UPTIME_MONITORED_ENDPOINTS, or the app's own deep health check. */
export const monitoredEndpoints = (): string[] => {
  const configured = (process.env.UPTIME_MONITORED_ENDPOINTS ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  return configured.length > 0 ? configured : DEFAULT_ENDPOINTS;
};

export async function runUptimeChecks(): Promise<UptimeCheckResult[]> {
  const results: UptimeCheckResult[] = [];
  for (const url of monitoredEndpoints()) results.push(await checkEndpoint(url));
  return results;
}

export const getUptimeHistory = (limit = 50) => db.uptimeCheck.findMany({ orderBy: { createdAt: "desc" }, take: limit });

export type EndpointUptime = {
  url: string;
  /** Null when it was not checked in the last 24 hours. */
  latest: { status: "UP" | "DOWN"; statusCode: number; latencyMs: number; checkedAt: Date } | null;
  /** 0 to 1; null without checks. */
  uptime: number | null;
  averageLatencyMs: number | null;
  checks: number;
};

/** The last 24 hours of every monitored address, and of others that were checked in that time. */
export async function getUptime24h(now = new Date()): Promise<EndpointUptime[]> {
  const checks = await db.uptimeCheck.findMany({
    where: { createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    orderBy: { createdAt: "desc" },
    select: { url: true, status: true, statusCode: true, latencyMs: true, createdAt: true },
  });
  const byUrl = Map.groupBy(checks, ({ url }) => url);
  return [...new Set([...monitoredEndpoints(), ...byUrl.keys()])].map((url) => {
    const own = byUrl.get(url) ?? [];
    const [latest] = own;
    return {
      url,
      latest: latest
        ? { status: latest.status === "UP" ? "UP" : "DOWN", statusCode: latest.statusCode, latencyMs: latest.latencyMs, checkedAt: latest.createdAt }
        : null,
      uptime: own.length > 0 ? own.filter(({ status }) => status === "UP").length / own.length : null,
      averageLatencyMs: own.length > 0 ? Math.round(own.reduce((sum, { latencyMs }) => sum + latencyMs, 0) / own.length) : null,
      checks: own.length,
    };
  });
}
