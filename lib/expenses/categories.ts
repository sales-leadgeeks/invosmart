import type { ExpenseCategory } from "@prisma/client";
import { z } from "zod";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import type { DbTx } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import type { MessageKey, Translate } from "@/lib/i18n/core";
import type { InvoiceActor } from "@/lib/invoices/service";
import { requireOrganization } from "@/lib/workspace-settings";

/** Categories every workspace starts with; `expenses.categories.<key>` is their name. */
export const DEFAULT_CATEGORY_KEYS = [
  "supplies",
  "software",
  "equipment",
  "travel",
  "meals",
  "marketing",
  "contractors",
  "salaries",
  "rent",
  "internet",
  "fees",
  "taxes",
  "other",
] as const;

const MAX_CATEGORIES = 100;

export type CategoryLabel = Pick<ExpenseCategory, "key" | "name">;

export const categoryName = ({ key, name }: CategoryLabel, t: Translate): string => name ?? t(`expenses.categories.${key ?? "other"}` as MessageKey);

type CategoryDb = Pick<DbTx, "expenseCategory">;

/** The workspace's categories, archived ones included. Creates the defaults on first use. */
export const listCategories = async (db: CategoryDb, organizationId: string) => {
  const read = () =>
    db.expenseCategory.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, key: true, name: true, archivedAt: true, _count: { select: { expenses: true } } },
    });
  const categories = await read();
  if (categories.length > 0) return categories;
  await db.expenseCategory.createMany({ data: DEFAULT_CATEGORY_KEYS.map((key) => ({ organizationId, key })), skipDuplicates: true });
  return read();
};

export type CategoryRow = Awaited<ReturnType<typeof listCategories>>[number];

/** Choices for the category field: the active ones, plus the one an expense already has. */
export const categoryOptions = (categories: CategoryRow[], t: Translate, currentId?: string) =>
  categories
    .filter(({ id, archivedAt }) => !archivedAt || id === currentId)
    .map((category) => ({ id: category.id, name: categoryName(category, t) }));

const categoryNameField = z.string().trim().min(1).max(60);
export const CategoryCreateSchema = z.object({ name: categoryNameField }).strict();
export const CategoryUpdateSchema = z.object({ name: categoryNameField, archived: z.boolean() }).partial().strict();

const audit = (actor: InvoiceActor, action: string, categoryId: string, details: Record<string, unknown>) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action,
    entity: "ExpenseCategory",
    entityId: categoryId,
    details,
    ipAddress: actor.ipAddress,
  });

const assertNameFree = async (db: CategoryDb, organizationId: string, name: string, exceptId?: string) => {
  const taken = await db.expenseCategory.findFirst({
    where: { organizationId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (taken) throw new DomainError("CATEGORY_EXISTS", "A category with this name already exists", 409, "name");
};

const findCategory = async (db: CategoryDb, organizationId: string, id: string) => {
  const category = await db.expenseCategory.findFirst({ where: { id, organizationId } });
  if (!category) throw notFoundError("Category");
  return category;
};

export const createCategory = async (db: CategoryDb, actor: InvoiceActor, { name }: z.output<typeof CategoryCreateSchema>) => {
  const organizationId = requireOrganization(actor);
  if ((await listCategories(db, organizationId)).length >= MAX_CATEGORIES) {
    throw new DomainError("TOO_MANY_CATEGORIES", `At most ${MAX_CATEGORIES} categories`, 409);
  }
  await assertNameFree(db, organizationId, name);
  const category = await db.expenseCategory.create({ data: { organizationId, name } });
  audit(actor, "EXPENSE_CATEGORY_CREATE", category.id, { name });
  return category;
};

export const updateCategory = async (db: CategoryDb, actor: InvoiceActor, id: string, { name, archived }: z.output<typeof CategoryUpdateSchema>) => {
  const organizationId = requireOrganization(actor);
  const previous = await findCategory(db, organizationId, id);
  if (name !== undefined) {
    if (previous.key) throw new DomainError("CATEGORY_IS_DEFAULT", "A default category cannot be renamed", 409);
    await assertNameFree(db, organizationId, name, id);
  }
  const category = await db.expenseCategory.update({
    where: { id },
    data: {
      ...(name === undefined ? {} : { name }),
      ...(archived === undefined ? {} : { archivedAt: archived ? (previous.archivedAt ?? new Date()) : null }),
    },
  });
  audit(actor, "EXPENSE_CATEGORY_UPDATE", id, { name: category.name ?? category.key, previousName: previous.name, archived: category.archivedAt !== null });
  return category;
};

/** Only a category the workspace added and never used; anything else is archived instead. */
export const deleteCategory = async (db: CategoryDb, actor: InvoiceActor, id: string): Promise<void> => {
  const category = await findCategory(db, requireOrganization(actor), id);
  const { count } = await db.expenseCategory.deleteMany({ where: { id, key: null, expenses: { none: {} } } });
  if (count === 0) throw new DomainError("CATEGORY_IN_USE", "Default categories and categories with expenses can only be archived", 409);
  audit(actor, "EXPENSE_CATEGORY_DELETE", id, { name: category.name });
};
