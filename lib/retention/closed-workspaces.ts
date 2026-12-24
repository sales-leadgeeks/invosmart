import type { Prisma } from "@prisma/client";

import type { DbTx } from "@/lib/db";

import { deleteInBatches, emptyOutcome, type RetentionConfig } from "./purge";

type ClosedWorkspaceDb = Pick<DbTx, "invoice" | "client" | "organization">;

/**
 * Erases what is left of workspaces that were closed more than
 * closedWorkspaceDays ago: invoices (payments, receipts and credit notes go
 * with them), then clients, then the workspace with its expenses. A workspace
 * goes only when the rest is gone, so a large one can take several runs.
 */
export const purgeClosedWorkspaces = async (db: ClosedWorkspaceDb, { now, dryRun, config }: { now: Date; dryRun: boolean; config: RetentionConfig }) => {
  const closed: Prisma.OrganizationWhereInput = { closedAt: { lt: new Date(now.getTime() - config.closedWorkspaceDays * 24 * 60 * 60 * 1000) } };
  if (dryRun) return { closedWorkspacesDeleted: await db.organization.count({ where: closed }) };

  const oldest = { select: { id: true }, take: config.batchSize, orderBy: { createdAt: "asc" } } as const;
  await deleteInBatches(
    config,
    emptyOutcome(),
    () => db.invoice.findMany({ where: { organization: closed }, ...oldest }),
    (ids) => db.invoice.deleteMany({ where: { id: { in: ids } } }),
  );
  await deleteInBatches(
    config,
    emptyOutcome(),
    () => db.client.findMany({ where: { organization: closed, invoices: { none: {} } }, ...oldest }),
    (ids) => db.client.deleteMany({ where: { id: { in: ids } } }),
  );
  const workspaces = emptyOutcome();
  await deleteInBatches(
    config,
    workspaces,
    () => db.organization.findMany({ where: { ...closed, invoices: { none: {} }, clients: { none: {} } }, ...oldest }),
    (ids) => db.organization.deleteMany({ where: { id: { in: ids } } }),
  );
  return { closedWorkspacesDeleted: workspaces.affected };
};
