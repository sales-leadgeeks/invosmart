// Replays prisma/migrations against an in-process PGlite, one file at a time,
// so a test can stop half-way, insert rows as an older release would have
// stored them, and apply the rest. `serve.mjs --check` covers the same chain
// through the real Prisma CLI, including drift; this harness covers data.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import { PGlite } from "@electric-sql/pglite";

const migrationsDir = resolve(__dirname, "../../../../prisma/migrations");

export const migrationNames = (): string[] =>
  readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

const migrationSql = (name: string) => readFileSync(resolve(migrationsDir, name, "migration.sql"), "utf8");

export class MigrationReplay {
  private applied = new Set<string>();

  private constructor(readonly pg: PGlite) {}

  static async start() {
    return new MigrationReplay(await PGlite.create("memory://"));
  }

  async apply(name: string) {
    await this.pg.exec(migrationSql(name));
    this.applied.add(name);
  }

  /** Applies pending migrations in order, up to and including `name`. */
  async upTo(name: string) {
    const names = migrationNames();
    if (!names.includes(name)) throw new Error(`unknown migration ${name}`);
    for (const candidate of names) {
      if (candidate > name) break;
      if (!this.applied.has(candidate)) await this.apply(candidate);
    }
  }

  async toLatest() {
    await this.upTo(migrationNames().at(-1)!);
  }

  async rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.pg.query<T>(sql, params)).rows;
  }

  async close() {
    await this.pg.close();
  }
}
