// Harness check: the queries right after a SQL error succeed. node-postgres
// opens a new connection after a failed statement, which the PGlite server has to
// admit while the old one closes (test/e2e/support/db/pglite-command.mjs).
import { describe, expect, it } from "vitest";

import type { DbTx } from "@/lib/db";

import { db, uid } from "./harness/fixtures";

describe("pglite error handling over the socket server", () => {
  it("answers count and SELECT 1 straight away after a P2002", async () => {
    const email = `int+p2002-${uid()}@invosmart.test`;
    await db.user.create({ data: { email } });

    await expect(db.user.create({ data: { email } })).rejects.toMatchObject({ code: "P2002" });

    for (let i = 0; i < 3; i += 1) {
      expect(await db.user.count({ where: { email } })).toBe(1);
      const [{ one }] = await db.$queryRaw<{ one: number }[]>`SELECT 1 AS one`;
      expect(one).toBe(1);
    }
  });

  // PostgreSQL semantics hold: the transaction is aborted, not the connection.
  it.each([
    ["model query", (tx: DbTx) => tx.user.count()],
    ["raw query", (tx: DbTx) => tx.$queryRaw`SELECT 1`],
  ])("reports an aborted transaction (25P02) after a caught error, then a %s", async (_label, next) => {
    const email = `int+txdup-${uid()}@invosmart.test`;
    await db.user.create({ data: { email } });

    const error = await db
      .$transaction(async (tx) => {
        try {
          await tx.user.create({ data: { email } });
        } catch {
          // swallowed on purpose: Postgres has aborted the transaction
        }
        await next(tx);
      })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(error).toMatchObject({ meta: { driverAdapterError: { cause: { originalCode: "25P02" } } } });

    // The rollback left the database usable.
    expect(await db.user.count({ where: { email } })).toBe(1);
  });
});
