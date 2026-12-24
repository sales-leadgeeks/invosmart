// Runs in the test worker before each integration file is imported.
// 1. Guards the injected database URL (loopback, E2E_DB_PORT+10, single connection).
// 2. Replaces the worker env with an explicit one, so an ambient DATABASE_URL
//    (shell, CI placeholder) or a repo .env can never be the target.
// 3. Loads @/lib/db after that, never before, and waits for the connection.
import { afterAll, beforeAll, inject } from "vitest";

import { assertIntegrationDatabaseUrl, assertLoopbackStubUrl, buildIntegrationEnv } from "./env";

const databaseUrl = assertIntegrationDatabaseUrl(inject("integrationDatabaseUrl"), inject("integrationDbPort"));
const stubUrl = assertLoopbackStubUrl(inject("integrationStubUrl"));

const globals = globalThis as typeof globalThis & {
  __integrationAmbientDatabaseUrl?: string | null;
};

if (globals.__integrationAmbientDatabaseUrl === undefined) {
  globals.__integrationAmbientDatabaseUrl = process.env.DATABASE_URL ?? null;
}

Object.assign(process.env, buildIntegrationEnv(databaseUrl, stubUrl));

// The app's own client (with its money extension), created only now that
// DATABASE_URL is the guarded one; it stays in globalThis.__db for modules that
// a test reloads. One client per file; files run one after another, each in its
// own fork. Errors no longer drop the connection: pglite-server.mjs filters
// PGlite's duplicate ReadyForQuery after an ErrorResponse (electric-sql/pglite#958).
const { db: client } = await import("@/lib/db");

beforeAll(async () => {
  // The server is ready before tests start; retry only covers a slow first accept.
  let lastError: unknown;
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      await client.$connect();
      await client.$queryRaw`SELECT 1`;
      return;
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 200 * attempt));
    }
  }
  throw lastError;
});

afterAll(async () => {
  // PGlite is a single backend session, so Prisma's named prepared statements
  // outlive this connection and would collide with the next file's (42P05).
  await client.$executeRawUnsafe("DEALLOCATE ALL");
  await client.$disconnect();
});
