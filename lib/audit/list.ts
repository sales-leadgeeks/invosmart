import type { Prisma } from "@prisma/client";

import { db } from "@/lib/db";
import { firstParam, pageInfo, pageWindow, parseListQuery, type SearchParams } from "@/lib/lists";

const DAY = 86_400_000;
const PAGE_SIZE = 50;

const day = (value: string | undefined): Date | undefined => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? new Date(`${value}T00:00:00Z`) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
};

/** The audit entries of every workspace, for platform administrators only. */
export const listAuditLogs = async (params: SearchParams) => {
  const query = parseListQuery(params, ["createdAt"], { sort: "createdAt", dir: "desc", pageSize: PAGE_SIZE });
  const { q } = query;
  const [from, to] = [day(firstParam(params.from)), day(firstParam(params.to))];
  const where: Prisma.AuditLogWhereInput = {
    entity: firstParam(params.record) || undefined,
    createdAt: from || to ? { gte: from, lt: to && new Date(to.getTime() + DAY) } : undefined,
    OR: q
      ? [
          { action: { contains: q, mode: "insensitive" } },
          { entityId: q },
          { tenantId: q },
          { userId: q },
          { user: { email: { contains: q, mode: "insensitive" } } },
        ]
      : undefined,
  };
  const [logs, total, entities] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { user: { select: { name: true, email: true } } },
      ...pageWindow(query),
    }),
    db.auditLog.count({ where }),
    db.auditLog.groupBy({ by: ["entity"], orderBy: { entity: "asc" } }),
  ]);
  return { logs, entities: entities.map(({ entity }) => entity), pagination: pageInfo(query, total) };
};
