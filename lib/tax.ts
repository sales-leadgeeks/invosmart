import type { DbTx } from "@/lib/db";
import type { TaxLine, TaxRef } from "@/lib/invoices/calculate";

export { initialTaxRates, PPN_DEFAULT } from "./tax-defaults";

export type DocumentDefaults = {
  taxes: TaxRef[];
  taxInclusive: boolean;
  timeZone: string;
  currency: string;
};

export const DEFAULT_TIME_ZONE = "Asia/Jakarta";

/** Workspace settings copied into a new document. */
export const getDocumentDefaults = async (
  db: Pick<DbTx, "organization">,
  organizationId: string | null,
): Promise<DocumentDefaults> => {
  const organization = organizationId
    ? await db.organization.findUnique({
        where: { id: organizationId },
        select: {
          defaultCurrency: true,
          timeZone: true,
          taxInclusive: true,
          taxRates: {
            where: { isDefault: true, archivedAt: null },
            select: { name: true, rateBps: true },
            orderBy: { createdAt: "asc" },
          },
        },
      })
    : null;
  return {
    taxes: organization?.taxRates ?? [],
    taxInclusive: organization?.taxInclusive ?? false,
    timeZone: organization?.timeZone ?? DEFAULT_TIME_ZONE,
    currency: organization?.defaultCurrency ?? "IDR",
  };
};

const isTaxLine = (value: unknown): value is TaxLine => {
  if (!value || typeof value !== "object") return false;
  const line = value as Record<string, unknown>;
  return typeof line.name === "string" && ["rateBps", "base", "amount"].every((key) => typeof line[key] === "number");
};

/**
 * Tax lines of a stored document. A row written by the previous release has a
 * tax amount but no lines; it reads as one unnamed tax.
 */
export const readTaxLines = (document: { taxes?: unknown; subtotal: number; tax: number }): TaxLine[] => {
  const lines = Array.isArray(document.taxes) ? document.taxes.filter(isTaxLine) : [];
  if (lines.length > 0 || document.tax <= 0) return lines;
  const rateBps = document.subtotal > 0 ? Math.round((document.tax * 10_000) / document.subtotal) : 0;
  return [{ name: "Tax", rateBps, base: document.subtotal, amount: document.tax }];
};
