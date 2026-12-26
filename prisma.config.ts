import { existsSync } from "node:fs";

import { defineConfig } from "prisma/config";

// The Prisma CLI does not read .env itself. Variables that are set already win.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  // `prisma generate` and `prisma validate` need no database, so a missing URL is not refused here.
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
