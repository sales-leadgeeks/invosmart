import { Prisma, type FeatureFlag } from "@prisma/client";
import { z } from "zod";

import { AuditAction, AuditEntity } from "@/lib/audit/auditLogger";
import { db } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";

/** Flags are on or off for the whole deployment; an off flag can still be on for some workspaces or people. */
export type FlagContext = { tenantId?: string; userId?: string };

const DEFAULT_FLAGS: Record<string, boolean> = {
  bayesian_ab_overlay: true,
};

const ids = z.array(z.string().trim().min(1).max(100)).max(500);

export const createFlagSchema = z
  .object({
    key: z.string().trim().regex(/^[a-z][a-z0-9_]{0,79}$/, "Use lower-case letters, digits and underscores"),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional(),
    enabled: z.boolean(),
    targetTenants: ids.default([]),
    targetUsers: ids.default([]),
  })
  .strict();

/** The key is what the code asks for, so it cannot change afterwards. */
export const updateFlagSchema = z
  .object({ name: createFlagSchema.shape.name, description: createFlagSchema.shape.description, enabled: z.boolean(), targetTenants: ids, targetUsers: ids })
  .partial()
  .strict();

/** Older rows hold a JSON string or a single id instead of a list. */
export const targetIds = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== "string" || !value) return [];
  try {
    return targetIds(JSON.parse(value));
  } catch {
    return [value];
  }
};

/** Falls back to the default of the flag, or off, when it is missing or cannot be read. */
export const getFlag = async (key: string, { tenantId, userId }: FlagContext = {}): Promise<boolean> => {
  try {
    const flag = await db.featureFlag.findUnique({ where: { key } });
    if (!flag) return DEFAULT_FLAGS[key] ?? false;
    return (
      flag.enabled ||
      (tenantId !== undefined && targetIds(flag.targetTenants).includes(tenantId)) ||
      (userId !== undefined && targetIds(flag.targetUsers).includes(userId))
    );
  } catch (error) {
    logger.error("Feature flag could not be evaluated", { flag: key, error });
    return DEFAULT_FLAGS[key] ?? false;
  }
};

export const listFlags = (): Promise<FeatureFlag[]> => db.featureFlag.findMany({ orderBy: { key: "asc" } });

const recorded = ({ key, name, description, enabled, targetTenants, targetUsers }: FeatureFlag) => ({ key, name, description, enabled, targetTenants, targetUsers });

const audit = (tx: Pick<typeof db, "auditLog">, action: AuditAction, userId: string, previous: FeatureFlag | null, next: FeatureFlag | null) =>
  tx.auditLog.create({
    data: {
      userId,
      action,
      entity: AuditEntity.FEATURE_FLAG,
      entityId: (next ?? previous)!.id,
      details: { previous: previous && recorded(previous), next: next && recorded(next) },
    },
  });

const hasCode = (error: unknown, code: string) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

export const createFlag = async (input: z.output<typeof createFlagSchema>, userId: string): Promise<FeatureFlag> => {
  try {
    return await db.$transaction(async (tx) => {
      const flag = await tx.featureFlag.create({ data: { ...input, description: input.description || null } });
      await audit(tx, AuditAction.FEATURE_FLAG_SAVE, userId, null, flag);
      return flag;
    });
  } catch (error) {
    if (hasCode(error, "P2002")) throw new DomainError("FLAG_KEY_TAKEN", "A flag with this key already exists", 409, "key");
    throw error;
  }
};

export const updateFlag = (id: string, input: z.output<typeof updateFlagSchema>, userId: string): Promise<FeatureFlag> =>
  db.$transaction(async (tx) => {
    const previous = await tx.featureFlag.findUnique({ where: { id } });
    if (!previous) throw notFoundError("Flag");
    const next = await tx.featureFlag.update({
      where: { id },
      data: { ...input, ...(input.description === undefined ? {} : { description: input.description || null }) },
    });
    await audit(tx, AuditAction.FEATURE_FLAG_SAVE, userId, previous, next);
    return next;
  });

export const deleteFlag = async (id: string, userId: string): Promise<void> => {
  await db.$transaction(async (tx) => {
    const flag = await tx.featureFlag.findUnique({ where: { id } });
    if (!flag) throw notFoundError("Flag");
    await tx.featureFlag.delete({ where: { id } });
    await audit(tx, AuditAction.FEATURE_FLAG_DELETE, userId, flag, null);
  });
};
