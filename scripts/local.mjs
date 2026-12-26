// `npm run local`: the whole app on this machine with one command. It needs only
// `npm install`: no PostgreSQL, no Docker, no accounts. The database is PGlite,
// kept in .local/db; delete that directory to start over.
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { pgliteServerArgs } from "../test/e2e/support/db/pglite-command.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DB_PORT = 54320;
const APP_PORT = 1234;
// One connection, because all of them share one session in PGlite.
const DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${DB_PORT}/postgres?connection_limit=1&pool_timeout=60`;

/** Secrets that only this machine needs, and open registration to try the app with; the rest of .env.example stays as it is. */
export const localEnv = (example, secret = () => randomBytes(32).toString("base64")) =>
  ["NEXTAUTH_SECRET", "CRON_SECRET", "WORKSPACE_NOTIFICATION_ENCRYPTION_KEY"].reduce(
    (text, name) => text.replace(new RegExp(`^${name}=.*$`, "m"), `${name}=${secret()}`),
    example.replace(/^REGISTRATION=.*$/m, "REGISTRATION=open"),
  );

const children = new Set();
const env = { ...process.env, DATABASE_URL, DIRECT_URL: DATABASE_URL, NEXT_TELEMETRY_DISABLED: "1" };

const start = (command, args, options = {}) => {
  const child = spawn(command, args, { cwd: root, env, stdio: "inherit", ...options });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
};

const run = async (label, command, args) => {
  console.log(`\n> ${label}`);
  const [code] = await once(start(command, args), "exit");
  if (code !== 0) throw new Error(`${label} failed`);
};

const startDatabase = async () => {
  mkdirSync(join(root, ".local"), { recursive: true });
  // Its own process group: Ctrl+C must reach the app first, then the database.
  const child = start(process.execPath, pgliteServerArgs({ port: DB_PORT, dataDir: join(root, ".local/db") }), { stdio: ["ignore", "pipe", "inherit"], detached: true });
  await new Promise((ready, failed) => {
    child.stdout.on("data", (chunk) => String(chunk).includes("listening") && ready());
    child.once("exit", () => failed(new Error(`The local database did not start. Is \`npm run local\` already running, or port ${DB_PORT} in use?`)));
  });
  return child;
};

const main = async () => {
  if (!process.versions.node.startsWith("26.")) throw new Error(`Node.js 26 is needed; this is ${process.versions.node}`);
  if (!existsSync(join(root, "node_modules"))) throw new Error("Run `npm install` first");
  const envFile = join(root, ".env");
  if (!existsSync(envFile)) {
    writeFileSync(envFile, localEnv(readFileSync(join(root, ".env.example"), "utf8")), { mode: 0o600 });
    console.log("> Created .env with new local secrets");
  }

  const database = await startDatabase();
  const stop = async () => {
    for (const child of children) if (child !== database) child.kill("SIGTERM");
    if (database.exitCode === null) {
      database.kill("SIGTERM");
      await once(database, "exit");
    }
  };
  // The app gets the same signal from the terminal; what is left here is the database.
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {});

  try {
    await run("Prepare the database client", "npx", ["--no-install", "prisma", "generate"]);
    await run("Update the database", "npx", ["--no-install", "prisma", "migrate", "deploy"]);
    await run("Demo data", "npm", ["run", "--silent", "db:seed"]);
    console.log(`\n> Open http://localhost:${APP_PORT} and sign in as demo@example.com with the password demo-invosmart`);
    const app = start("npx", ["--no-install", "next", "dev", "-p", String(APP_PORT)]);
    process.once("SIGTERM", () => app.kill("SIGTERM"));
    await once(app, "exit");
  } finally {
    await stop();
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  });
}
