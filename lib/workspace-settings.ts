import { z } from "zod";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import type { InvoiceActor } from "@/lib/invoices/service";
import { PublicUrlSchema } from "@/lib/net/safe-request";
import { CurrencySchema, HexColorSchema, LocaleUpdateSchema, TaxRefSchema } from "@/lib/schemas";

const isTimeZone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const WorkspaceSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    defaultCurrency: CurrencySchema.unwrap(),
    timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone"),
    taxInclusive: z.boolean(),
    documentLocale: LocaleUpdateSchema.shape.locale,
    address: optionalText(500),
    taxId: optionalText(40),
    email: z.string().trim().toLowerCase().email().nullable(),
    phone: optionalText(40),
    paymentInstructions: optionalText(500),
    setupSkipped: z.boolean(),
    logoUrl: PublicUrlSchema.nullable(),
    primaryColor: HexColorSchema,
    fontFamily: z.enum(["sans", "serif", "mono"]),
  })
  .partial()
  .strict();

export type WorkspaceSettingsInput = z.output<typeof WorkspaceSettingsSchema>;

export const TaxRateCreateSchema = TaxRefSchema.extend({ isDefault: z.boolean().default(false) }).strict();
export const TaxRateUpdateSchema = TaxRefSchema.extend({ isDefault: z.boolean() }).partial().strict();

/** Invoices take at most five taxes, so more defaults could never be applied. */
export const MAX_ACTIVE_TAX_RATES = 20;
const MAX_DEFAULT_TAX_RATES = 5;

const settingsSelect = {
  id: true,
  name: true,
  defaultCurrency: true,
  timeZone: true,
  taxInclusive: true,
  documentLocale: true,
  address: true,
  taxId: true,
  email: true,
  phone: true,
  paymentInstructions: true,
  setupSkipped: true,
  logoUrl: true,
  primaryColor: true,
  fontFamily: true,
  taxRates: {
    where: { archivedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, rateBps: true, isDefault: true },
  },
} as const;

export const getWorkspaceSettings = (db: Pick<Db, "organization">, organizationId: string) =>
  db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: settingsSelect });

export type WorkspaceSettings = Awaited<ReturnType<typeof getWorkspaceSettings>>;

export const requireOrganization = ({ organizationId }: Pick<InvoiceActor, "organizationId">): string => {
  if (!organizationId) throw notFoundError("Workspace");
  return organizationId;
};

const audit = (actor: InvoiceActor, action: string, details: Record<string, unknown>) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action,
    entity: "Organization",
    entityId: actor.organizationId ?? undefined,
    details,
    ipAddress: actor.ipAddress,
  });

export const updateWorkspaceSettings = async (db: Db, actor: InvoiceActor, input: WorkspaceSettingsInput) => {
  const id = requireOrganization(actor);
  const previous = await getWorkspaceSettings(db, id);
  const updated = await db.organization.update({ where: { id }, data: input, select: settingsSelect });
  const changed = (Object.keys(input) as Array<keyof WorkspaceSettingsInput>).filter((key) => previous[key] !== updated[key]);
  if (changed.length > 0) {
    audit(actor, "WORKSPACE_SETTINGS_UPDATE", {
      changes: Object.fromEntries(changed.map((key) => [key, { from: previous[key], to: updated[key] }])),
    });
  }
  return updated;
};

const assertDefaultsAllowed = async (db: Pick<Db, "taxRate">, organizationId: string, adding: number) => {
  const defaults = await db.taxRate.count({ where: { organizationId, archivedAt: null, isDefault: true } });
  if (defaults + adding > MAX_DEFAULT_TAX_RATES) {
    throw new DomainError("TOO_MANY_DEFAULT_TAXES", `At most ${MAX_DEFAULT_TAX_RATES} taxes can be default`, 409);
  }
};

export const createTaxRate = async (db: Db, actor: InvoiceActor, input: z.output<typeof TaxRateCreateSchema>) => {
  const organizationId = requireOrganization(actor);
  if ((await db.taxRate.count({ where: { organizationId, archivedAt: null } })) >= MAX_ACTIVE_TAX_RATES) {
    throw new DomainError("TOO_MANY_TAXES", `At most ${MAX_ACTIVE_TAX_RATES} active taxes`, 409);
  }
  if (input.isDefault) await assertDefaultsAllowed(db, organizationId, 1);
  const rate = await db.taxRate.create({ data: { ...input, organizationId } });
  audit(actor, "TAX_RATE_CREATE", { taxRateId: rate.id, ...input });
  return rate;
};

const findTaxRate = async (db: Db, organizationId: string, id: string) => {
  const rate = await db.taxRate.findFirst({ where: { id, organizationId, archivedAt: null } });
  if (!rate) throw notFoundError("Tax rate");
  return rate;
};

export const updateTaxRate = async (db: Db, actor: InvoiceActor, id: string, input: z.output<typeof TaxRateUpdateSchema>) => {
  const organizationId = requireOrganization(actor);
  const previous = await findTaxRate(db, organizationId, id);
  if (input.isDefault && !previous.isDefault) await assertDefaultsAllowed(db, organizationId, 1);
  const rate = await db.taxRate.update({ where: { id }, data: input });
  audit(actor, "TAX_RATE_UPDATE", {
    taxRateId: id,
    from: { name: previous.name, rateBps: previous.rateBps, isDefault: previous.isDefault },
    to: { name: rate.name, rateBps: rate.rateBps, isDefault: rate.isDefault },
  });
  return rate;
};

export const archiveTaxRate = async (db: Db, actor: InvoiceActor, id: string): Promise<void> => {
  const rate = await findTaxRate(db, requireOrganization(actor), id);
  await db.taxRate.update({ where: { id }, data: { archivedAt: new Date(), isDefault: false } });
  audit(actor, "TAX_RATE_ARCHIVE", { taxRateId: id, name: rate.name, rateBps: rate.rateBps });
};
