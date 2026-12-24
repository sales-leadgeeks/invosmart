/**
 * Repairs invoices that the previous release changed while a deploy was running
 * (lib/invoices/reconcile.ts). The deploy job runs it after every release; it
 * finds nothing when there is nothing to do.
 *
 *   DATABASE_URL=postgresql://... npm run db:reconcile            # dry run (default)
 *   DATABASE_URL=postgresql://... npm run db:reconcile -- --apply # write
 *
 * DATABASE_URL must be exported, so the target is always an explicit choice; a
 * value that is only in .env is not read.
 */
import { db } from "@/lib/db";
import { balanceInvoice, findUnbalanced } from "@/lib/invoices/reconcile";

const main = async () => {
  if (!process.env.DATABASE_URL) throw new Error("Refusing to run: DATABASE_URL is not set in the environment.");
  const apply = process.argv.includes("--apply");
  const ids = await findUnbalanced(db);
  console.log(`Invoices whose balance does not follow from their payments: ${ids.length}`);
  if (apply) {
    for (const id of ids) await balanceInvoice(db, id);
    // Only the count: the logs of the deploy job are public.
    console.log(`Repaired: ${ids.length}`);
  } else if (ids.length > 0) {
    console.log(`  ${ids.join("\n  ")}\nNothing was changed. Add -- --apply to repair them.`);
  }
};

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
