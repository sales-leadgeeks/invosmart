// `npm run test:coverage`: the unit and the integration tests together, with the
// lines they reach between them. Falling below a threshold fails the run.
import { defineConfig } from "vitest/config";

/** Where a mistake costs money or shows someone else's data. */
const CRITICAL = {
  money: "lib/{money,tax,tax-defaults}.ts",
  numbering: "lib/numbering.ts",
  invoices: "lib/invoices/**",
  payments: "{lib/payments,app/api/payments,app/api/share}/**",
  authorization: "{lib/{workspaces,workspace-*,api-keys,api-scopes,signed-links,cron-auth,security,rate-limit}.ts,lib/{api,auth,security}/**,lib/api-v1/{auth,route}.ts,server/auth.ts,middleware.ts}",
};

export default defineConfig({
  test: {
    projects: ["./vitest.config.mts", "./vitest.integration.config.mts"],
    coverage: {
      provider: "v8",
      include: ["{app,components,context,hooks,lib,middleware,server}/**/*.{ts,tsx}", "middleware.ts"],
      exclude: ["**/__tests__/**", "**/*.test.*", "**/*.d.ts"],
      reporter: ["text-summary", "html", "json-summary", "json"],
      reportsDirectory: "coverage",
      thresholds: {
        // Raised to 80 with the page and component tests of item 39.
        lines: 70,
        ...Object.fromEntries(Object.values(CRITICAL).map((glob) => [glob, { lines: 95 }])),
      },
    },
  },
});
