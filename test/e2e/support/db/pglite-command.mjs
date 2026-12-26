// The stock pglite-server (@electric-sql/pglite-socket), an in-memory or
// on-disk PostgreSQL for tests and `npm run local`.
//
// PGlite is a single PostgreSQL backend: its socket clients share one session,
// transactions included, so every database URL here sets connection_limit=1.
// The server still admits two: node-postgres replaces a connection after a
// failed statement, and the new one can arrive before the old one has closed.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../../../node_modules/@electric-sql/pglite-socket/dist/scripts/server.js", import.meta.url));

/** Arguments for `node`. */
export const pgliteServerArgs = ({ port, dataDir }) => [
  script,
  `--db=${dataDir ? resolve(dataDir) : "memory://"}`,
  `--port=${port}`,
  "--host=127.0.0.1",
  "--max-connections=2",
];
