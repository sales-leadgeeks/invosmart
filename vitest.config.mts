import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Exact matches only, so next-auth/jwt keeps resolving to the real package.
    alias: [
      { find: /^@\//, replacement: `${path.resolve(__dirname, ".")}/` },
      { find: /^next-auth\/react$/, replacement: path.resolve(__dirname, "test/mocks/next-auth-react.ts") },
      { find: /^next-auth\/providers\/credentials$/, replacement: path.resolve(__dirname, "test/mocks/next-auth-credentials.ts") },
      { find: /^next-auth\/providers\/google$/, replacement: path.resolve(__dirname, "test/mocks/next-auth-google.ts") },
      { find: /^next-auth\/middleware$/, replacement: path.resolve(__dirname, "test/mocks/next-auth-middleware.ts") },
      { find: /^next-auth$/, replacement: path.resolve(__dirname, "test/mocks/next-auth.ts") },
      { find: /^@prisma\/client$/, replacement: path.resolve(__dirname, "test/mocks/prisma-client.ts") },
      { find: /^bcrypt$/, replacement: path.resolve(__dirname, "test/mocks/bcrypt.ts") },
      { find: /^posthog-js$/, replacement: path.resolve(__dirname, "test/mocks/posthog-js.ts") },
      { find: /^posthog-node$/, replacement: path.resolve(__dirname, "test/mocks/posthog-node.ts") },
      { find: /^@sentry\/nextjs$/, replacement: path.resolve(__dirname, "test/mocks/sentry-nextjs.ts") },
      { find: /^@sentry\/core$/, replacement: path.resolve(__dirname, "test/mocks/sentry-core.ts") },
      { find: /^reactflow\/dist\/style\.css$/, replacement: path.resolve(__dirname, "test/mocks/empty.css") },
      { find: /^reactflow$/, replacement: path.resolve(__dirname, "test/mocks/reactflow.ts") },
    ],
  },
  test: {
    // Component tests (.tsx) run in jsdom; a .ts test that needs a DOM says so
    // with a `@vitest-environment jsdom` comment.
    environment: "node",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    css: true,
    exclude: [
      "test/e2e/**/*.spec.ts",
      // node:test suites (stub, DB guard, schema helper); not Vitest files.
      "test/e2e/**/*.test.mjs",
      // node:test suites for the doc checks (npm run test:doc-checks).
      "scripts/docs-*.test.mjs",
      // [INT] layer: real Prisma against its own pglite-server, run by vitest.integration.config.mts.
      "test/integration/db/**",
      "**/node_modules/**",
      "**/dist/**",
    ],
    sequence: {
      concurrent: false,
    },
    coverage: {
      reporter: ["text", "html"],
      reportsDirectory: "coverage",
    },
  },
});
