import { PrismaPg } from "@prisma/adapter-pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDbAdapter } from "@/lib/db-adapter";

vi.mock("@prisma/adapter-pg", () => ({ PrismaPg: vi.fn() }));

const pool = (url?: string) => {
  createDbAdapter(url);
  return vi.mocked(PrismaPg).mock.lastCall!;
};

describe("createDbAdapter", () => {
  beforeEach(() => vi.unstubAllEnvs());

  it("reads the pool from the URL, with the names Prisma always had", () => {
    const url = "postgresql://u:p@db.example.com/app?schema=billing&connection_limit=3&pool_timeout=30&max_idle_connection_lifetime=0";
    expect(pool(url)).toEqual([{ connectionString: url, max: 3, connectionTimeoutMillis: 30_000, idleTimeoutMillis: 0, allowExitOnIdle: true }, { schema: "billing" }]);
  });

  it("never waits forever when the URL says nothing, or nonsense", () => {
    const defaults = { max: 5, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 300_000 };
    expect(pool("postgresql://db.example.com/app")[0]).toMatchObject(defaults);
    expect(pool("postgresql://db.example.com/app?connection_limit=many&pool_timeout=-1&max_idle_connection_lifetime=x")[0]).toMatchObject(defaults);
    // node-postgres would wait for a free connection that can never come.
    expect(pool("postgresql://db.example.com/app?connection_limit=0")[0]).toMatchObject(defaults);
  });

  it("can be made without a database, as in the build", () => {
    vi.stubEnv("DATABASE_URL", undefined);
    expect(pool()[0]).toMatchObject({ connectionString: undefined, max: 5 });
  });
});
