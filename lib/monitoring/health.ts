import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

const DB_PING_TIMEOUT_MS = 2_000;

/** Resolves when `SELECT 1` succeeds within the timeout; rejects otherwise. */
const pingDatabase = async () => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Database ping timed out")), DB_PING_TIMEOUT_MS);
  });
  try {
    await Promise.race([db.$queryRaw`SELECT 1`, timeout]);
  } finally {
    clearTimeout(timer);
  }
};

const healthResponse = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json({ ...body, timestamp: new Date().toISOString() }, { status, headers: { "Cache-Control": "no-store" } });

/** The process answers. Touches no dependency, so a database outage does not restart the app. */
export const liveness = () => healthResponse({ status: "ok" });

/** The app can serve requests: it reaches the database. The reason of a failure is only logged. */
export const readiness = async () => {
  try {
    await pingDatabase();
    return healthResponse({ status: "ok", checks: { db: "ok" } });
  } catch (error) {
    logger.error("Database health check failed", { error });
    return healthResponse({ status: "degraded", checks: { db: "error" } }, 503);
  }
};
