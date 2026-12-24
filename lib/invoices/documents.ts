import type { Prisma } from "@prisma/client";

import type { DbTx } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { calculateInvoice, InvoiceAmountError, type Discount, type LineInput, type TaxRef } from "@/lib/invoices/calculate";
import { readTaxLines, type DocumentDefaults } from "@/lib/tax";

/** Priced content shared by invoices, templates, quotes and schedules. */
export type DocumentContent = {
  items: LineInput[];
  currency: string;
  taxes?: TaxRef[];
  taxInclusive?: boolean;
  discount?: Discount | null;
};

/** The columns every priced document stores, computed from its content. */
export const documentColumns = (content: DocumentContent, defaults: Pick<DocumentDefaults, "taxes" | "taxInclusive">) => {
  const taxInclusive = content.taxInclusive ?? defaults.taxInclusive;
  const taxes = content.taxes ?? defaults.taxes;
  // `taxes` is stored as charged, summed over all lines. Once a line has its own
  // taxes, that sum no longer says which tax belongs to the other lines, so
  // every line then stores its taxes explicitly.
  const items = content.items.some((item) => item.taxes)
    ? content.items.map((item) => ({ ...item, taxes: item.taxes ?? taxes }))
    : content.items;
  try {
    const amounts = calculateInvoice({
      items,
      taxes,
      taxInclusive,
      discount: content.discount,
    });
    return {
      items: items as unknown as Prisma.InputJsonValue,
      currency: content.currency,
      subtotal: amounts.subtotal,
      tax: amounts.tax,
      total: amounts.total,
      taxInclusive,
      taxes: amounts.taxes as unknown as Prisma.InputJsonValue,
      discountType: content.discount?.type ?? null,
      discountValue: content.discount?.value ?? null,
      discount: amounts.discount,
    };
  } catch (error) {
    if (error instanceof InvoiceAmountError) throw new DomainError("AMOUNT_TOO_LARGE", error.message);
    throw error;
  }
};

/** A document row as stored; `items` and `taxes` are JSON columns. */
export type StoredDocument = {
  items: unknown;
  currency: string;
  subtotal: number;
  tax: number;
  taxInclusive: boolean;
  taxes: unknown;
  discountType: string | null;
  discountValue: number | null;
};

const readLine = (value: unknown): LineInput[] => {
  if (!value || typeof value !== "object") return [];
  // Early rows used { description, quantity, rate }.
  const raw = value as Record<string, unknown>;
  const qty = Number(raw.qty ?? raw.quantity ?? 1);
  const price = Number(raw.price ?? raw.rate ?? 0);
  if (!Number.isFinite(qty) || !Number.isFinite(price)) return [];
  return [
    {
      name: String(raw.name ?? raw.description ?? "Item"),
      qty,
      price,
      ...(raw.discount ? { discount: raw.discount as Discount } : {}),
      ...(Array.isArray(raw.taxes) ? { taxes: raw.taxes as TaxRef[] } : {}),
    },
  ];
};

export const readLineItems = (items: unknown): LineInput[] => (Array.isArray(items) ? items.flatMap(readLine) : []);

/** Reads stored columns back into content, for editing, copying and templates. */
export const readDocumentContent = (document: StoredDocument): Required<DocumentContent> => {
  const items = readLineItems(document.items);
  const taxes = readTaxLines(document).map(({ name, rateBps }) => ({ name, rateBps }));
  return {
    items,
    currency: document.currency,
    taxes,
    taxInclusive: document.taxInclusive,
    discount:
      document.discountType && document.discountValue !== null
        ? { type: document.discountType as Discount["type"], value: document.discountValue }
        : null,
  };
};

/** Fails unless `clientId` is a client of this workspace. */
export const assertClientInScope = async (
  db: Pick<DbTx, "client">,
  scope: Prisma.ClientWhereInput,
  clientId: string | null | undefined,
): Promise<void> => {
  if (!clientId) return;
  const client = await db.client.findFirst({ where: { id: clientId, ...scope }, select: { id: true } });
  if (!client) throw notFoundError("Client");
};
