// `npm run db:seed`: creates the demo account (see demo.ts), once.
import { parseArgs } from "node:util";

import { db } from "@/lib/db";

import { seedDemo } from "./demo";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const main = async () => {
  const { values } = parseArgs({ options: { email: { type: "string", default: "demo@example.com" }, password: { type: "string" } } });
  const { hostname } = new URL(process.env.DATABASE_URL ?? "");
  // The default password is in the repository, so it must not reach a shared database.
  if (!values.password && !LOCAL_HOSTS.includes(hostname)) {
    throw new Error(`The database is on ${hostname}, not on this machine. Choose a password: npm run db:seed -- --password <password>`);
  }
  const login = { email: values.email, password: values.password ?? "demo-invosmart" };
  const result = await seedDemo(db, login);
  console.log(result === "created" ? `Demo account created. Sign in as ${login.email}${values.password ? "" : ` with the password ${login.password}`}` : `${login.email} exists already; nothing was changed.`);
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

// Once nothing is left to do, so audit entries still being written get saved.
process.once("beforeExit", async () => {
  // PGlite keeps the prepared statements of a closed connection; the next client would collide with them.
  await db.$executeRawUnsafe("DEALLOCATE ALL").catch(() => undefined);
  await db.$disconnect();
});
