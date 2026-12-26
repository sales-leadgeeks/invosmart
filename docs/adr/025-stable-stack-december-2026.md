# 25. Stable Versions of the Whole Stack

## Status
Accepted (2026-12-26). Updates the versions named in [001](001-nextjs-app-router.md).

## Context
Prisma 6 is no longer supported, and Next.js, React, Stripe, ESLint and the release tools were one or more major versions behind. The newest version of a package is not always one that the packages around it support.

## Decision
Take the newest stable release that everything around it supports. Never a beta.

| Part | From | To | Why not newer |
|---|---|---|---|
| Node.js | 24 | 26 LTS | |
| Next.js, React | 15.5, 18 | 16.5, 19.3 | |
| Prisma | 6 | 7.10 | Version 8 is days old. It removes `$extends`, on which the money types and the walls around the AI agents rest, and changes the error codes and the filters on JSON |
| TypeScript | 5.9 | 6.0 | typescript-eslint does not support 7 |
| NextAuth | 4 | 4 | Version 5 is a beta |
| Stripe | 17, API 2025-02-24 | 23, API 2026-12-16 | |
| ESLint, Vite, semantic-release | 9, 7, 23 | 10, 8, 26 | |
| PostgreSQL in CI | 16 | 18 | 19 passes the tests too, but 19.0 is its first release. 16 stays the oldest supported version |

- **Prisma connects through node-postgres** (`lib/db-adapter.ts`), because version 7 has no engine of its own. The pool is still set in `DATABASE_URL`.
- **The `prisma-client-js` generator stays.** It is deprecated, but its replacement moves the client into the repository and changes the import in more than 80 files. That belongs to the step to Prisma 8.
- **The build uses Turbopack**, the default of Next.js 16.

## Consequences
### Positive
* Every part has security support again, and the production dependencies have no known vulnerability.
* The filter that repaired a protocol error of PGlite is gone.

### Negative / Trade-offs
* The app checks the certificate of the database. A host with its own authority needs `sslrootcert` ([DATABASE.md](../DATABASE.md#production-environment-configuration)).
* A failed statement outside a transaction costs a new database connection.
* Three plugins inside `eslint-config-next` do not name ESLint 10 yet; `overrides` in `package.json` allows it.
* `package.json` runs `prisma generate` after an install, which Prisma no longer does itself.
