import { PrismaPg } from "@prisma/adapter-pg";

const POOL_SIZE = 5;
const WAIT_SECONDS = 10;
const IDLE_SECONDS = 300;

/**
 * Connects Prisma through node-postgres. The pool is set in the URL, with the
 * names Prisma always had, because node-postgres ignores them there:
 *
 * - connection_limit: connections per process (5)
 * - pool_timeout: seconds a query waits for a connection (10). node-postgres
 *   would wait forever for a database that does not answer.
 * - max_idle_connection_lifetime: seconds until an unused connection is closed
 *   (300; 0 keeps it)
 */
export const createDbAdapter = (connectionString = process.env.DATABASE_URL) => {
  // The build loads this module without a database.
  const settings = connectionString && URL.canParse(connectionString) ? new URL(connectionString).searchParams : new URLSearchParams();
  const number = (name: string, fallback: number) => {
    const value = Number(settings.get(name) ?? fallback);
    return Number.isInteger(value) && value >= 0 ? value : fallback;
  };
  return new PrismaPg(
    {
      connectionString,
      max: number("connection_limit", POOL_SIZE) || POOL_SIZE,
      connectionTimeoutMillis: number("pool_timeout", WAIT_SECONDS) * 1_000,
      idleTimeoutMillis: number("max_idle_connection_lifetime", IDLE_SECONDS) * 1_000,
      // A script ends when its work is done, not when its connections time out.
      allowExitOnIdle: true,
    },
    { schema: settings.get("schema") ?? undefined },
  );
};
