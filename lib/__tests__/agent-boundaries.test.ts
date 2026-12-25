import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * No automated action may touch financial or customer data. The agents reach
 * the database only through lib/ai/agent-db.ts, which refuses every other
 * table (test/integration/db/agent-db.test.ts). This test keeps that the only
 * way: it follows the imports of every agent module and fails when one of them
 * can get hold of the full client or of a business service.
 */
const ROOT = resolve(__dirname, "../..");
const AGENT_DB = "lib/ai/agent-db.ts";
/** Modules that hold the full client but only hand out something harmless: the restricted client, and appending to the audit log. */
const GATES = [AGENT_DB, "lib/audit/auditLogger.ts"];

/** Customer features in lib/ai: no agents, and they have no database access of their own. */
const CUSTOMER_MODULES = ["lib/ai/insight.ts", "lib/ai/invoice-draft.ts"];

const modulesIn = (dir: string) =>
  readdirSync(join(ROOT, dir))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => `${dir}/${name}`);

const AGENT_MODULES = [...modulesIn("lib/ai"), ...modulesIn("lib/federation")].filter((file) => file !== AGENT_DB && !CUSTOMER_MODULES.includes(file));

/** Every module an agent may be called from, besides the operator pages. */
const ENTRY_POINTS = [
  "app/api/cron/autonomy/route.ts",
  "app/api/federation/events/route.ts",
  "app/api/federation/status/route.ts",
  "app/api/ai/explain/route.ts",
  ...["app/api/opt", "app/api/devtools"].flatMap(function routes(dir: string): string[] {
    return readdirSync(join(ROOT, dir)).flatMap((name) => {
      const path = `${dir}/${name}`;
      if (statSync(join(ROOT, path)).isDirectory()) return routes(path);
      return name === "route.ts" ? [path] : [];
    });
  }),
];

const IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?["']([^"']+)["']|import\(["']([^"']+)["']\)/gm;

const resolveImport = (from: string, specifier: string): string | null => {
  const base = specifier.startsWith("@/") ? join(ROOT, specifier.slice(2)) : specifier.startsWith(".") ? resolve(ROOT, dirname(from), specifier) : null;
  if (!base) return null;
  const file = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base].find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  return file ? relative(ROOT, file) : null;
};

const importsOf = (file: string): string[] =>
  [...readFileSync(join(ROOT, file), "utf8").matchAll(IMPORT)].flatMap(([, named, dynamic]) => resolveImport(file, named ?? dynamic) ?? []);

/** Everything `file` can reach, with the path that leads there. */
const reachable = (file: string): Map<string, string[]> => {
  const seen = new Map<string, string[]>([[file, [file]]]);
  for (const [current, path] of seen) {
    if (GATES.includes(current)) continue;
    for (const next of importsOf(current)) if (!seen.has(next)) seen.set(next, [...path, next]);
  }
  return seen;
};

const FORBIDDEN = /^lib\/(db|numbering|invoices|clients|payments|quotes|expenses|receipts|reminders|recurring|tax|tax-defaults|workspace-settings|api-v1|events|notifications|email|webhooks|whatsapp)(\.ts|\/)/;
/** Arithmetic and formatting without side effects, which the shared model call uses. */
const HARMLESS = ["lib/invoices/calculate.ts"];

describe("agent boundaries", () => {
  it("finds the agents and their entry points", () => {
    expect(AGENT_MODULES).toEqual(expect.arrayContaining(["lib/ai/auto-actions.ts", "lib/ai/loop.ts", "lib/ai/recoveryAgent.ts", "lib/federation/sync.ts"]));
    expect(ENTRY_POINTS.length).toBeGreaterThan(8);
    expect(importsOf("lib/ai/loop.ts")).toContain("lib/ai/learning.ts");
  });

  it.each(AGENT_MODULES)("%s cannot reach the full database client or a business service", (file) => {
    const leaks = [...reachable(file)].filter(([target]) => FORBIDDEN.test(target) && !HARMLESS.includes(target)).map(([, path]) => path.join(" -> "));
    expect(leaks).toEqual([]);
  });

  it.each(ENTRY_POINTS)("%s leaves the database to the agents", (file) => {
    expect(importsOf(file).filter((target) => FORBIDDEN.test(target))).toEqual([]);
  });

  it("would notice a leak, also through another module", () => {
    expect(reachable("lib/feature-flags.ts").has("lib/db.ts")).toBe(true);
    expect(reachable("lib/api/platform-route.ts").get("lib/db.ts")!.length).toBeGreaterThan(2);
  });
});
