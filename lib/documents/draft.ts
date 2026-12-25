/**
 * Form state of a priced document (invoice, template, quote, schedule). Fields
 * hold what the person typed; `parseDraft` turns them into API input or into
 * messages per field. Pure, so it is tested without a browser.
 */
import type { MessageKey } from "@/lib/i18n/core";
import { calculateInvoice, InvoiceAmountError, type Discount, type InvoiceAmounts, type LineInput, type TaxRef } from "@/lib/invoices/calculate";
import { parseMoneyInput, toMoneyInput } from "@/lib/money";

export type TaxOption = TaxRef & { key: string };

export const taxKey = (tax: TaxRef) => `${tax.rateBps}:${tax.name}`;

/** Taxes of a line: the document's, none, or one specific tax set. */
export type LineTaxes = "document" | "none" | string;

export type LineDraft = {
  key: string;
  name: string;
  qty: string;
  price: string;
  /** "10%" or an amount. */
  discount: string;
  taxes: LineTaxes;
};

export type DocumentDraft = {
  client: string;
  clientId: string | null;
  currency: string;
  lines: LineDraft[];
  /** Keys of the taxes applied to the whole document. */
  taxes: string[];
  taxInclusive: boolean;
  discount: string;
  notes: string;
};

export type DraftErrors = {
  client?: MessageKey;
  discount?: MessageKey;
  form?: MessageKey;
  lines: Record<string, Partial<Record<"name" | "qty" | "price" | "discount", MessageKey>>>;
};

export type DocumentPayload = {
  client: string;
  clientId: string | null;
  currency: string;
  items: LineInput[];
  taxes: TaxRef[];
  taxInclusive: boolean;
  discount: Discount | null;
  notes: string | null;
};

let nextKey = 0;
export const emptyLine = (): LineDraft => ({ key: `line-${(nextKey += 1)}`, name: "", qty: "1", price: "", discount: "", taxes: "document" });

/** "10%" is a percentage, anything else an amount in `currency`. Empty is no discount. */
export const parseDiscount = (text: string, currency: string): Discount | null | undefined => {
  const value = text.trim();
  if (!value) return null;
  const percent = /^(\d{1,3})(?:[.,](\d{1,2}))?\s*%$/.exec(value);
  if (percent) {
    const bps = Number(percent[1]) * 100 + Number((percent[2] ?? "").padEnd(2, "0"));
    return bps === 0 ? null : bps <= 10_000 ? { type: "PERCENT", value: bps } : undefined;
  }
  const amount = parseMoneyInput(value, currency);
  return amount === null ? undefined : amount === 0 ? null : { type: "AMOUNT", value: amount };
};

const formatDiscount = (discount: Discount | null | undefined, currency: string): string =>
  discount ? (discount.type === "PERCENT" ? `${discount.value / 100}%` : toMoneyInput(discount.value, currency)) : "";

const setKey = (taxes: TaxRef[]) => taxes.map(taxKey).sort().join("|");

type DraftSource = {
  client?: string | null;
  clientId?: string | null;
  currency: string;
  items?: LineInput[];
  taxes: TaxRef[];
  taxInclusive: boolean;
  discount?: Discount | null;
  notes?: string | null;
};

export const createDraft = (source: DraftSource): DocumentDraft => {
  const items = source.items ?? [];
  // Stored lines carry their own taxes once any of them differs; the most
  // common set then becomes the document's again.
  const sets = items.filter((item) => item.taxes).map((item) => setKey(item.taxes ?? []));
  const common = sets.sort((a, b) => sets.filter((key) => key === b).length - sets.filter((key) => key === a).length)[0];
  const documentSet = sets.length > 0 ? common : setKey(source.taxes);
  return {
    client: source.client ?? "",
    clientId: source.clientId ?? null,
    currency: source.currency,
    lines: items.length
      ? items.map((item) => {
          const own = item.taxes ? setKey(item.taxes) : documentSet;
          return {
            ...emptyLine(),
            name: item.name,
            qty: String(item.qty),
            price: toMoneyInput(item.price, source.currency),
            discount: formatDiscount(item.discount, source.currency),
            taxes: own === documentSet ? "document" : own || "none",
          };
        })
      : [emptyLine()],
    taxes: documentSet ? documentSet.split("|") : [],
    taxInclusive: source.taxInclusive,
    discount: formatDiscount(source.discount, source.currency),
    notes: source.notes ?? "",
  };
};

/** Every tax the form can offer: the workspace's, plus those already on the document. */
export const taxOptions = (workspace: TaxRef[], items: LineInput[], charged: TaxRef[]): TaxOption[] => {
  const all = [...workspace, ...charged, ...items.flatMap((item) => item.taxes ?? [])];
  return [...new Map(all.map((tax) => [taxKey(tax), { name: tax.name, rateBps: tax.rateBps, key: taxKey(tax) }])).values()];
};

const resolveTaxes = (keys: string[], options: TaxOption[]): TaxRef[] =>
  keys.flatMap((key) => options.filter((option) => option.key === key).map(({ name, rateBps }) => ({ name, rateBps })));

const parseQuantity = (text: string): number | null => {
  const value = Number(text.trim());
  return /^\d+$/.test(text.trim()) && value > 0 && value <= 1_000_000 ? value : null;
};

const isBlank = (line: LineDraft) => !line.name.trim() && !line.price.trim() && !line.discount.trim();

export type ParsedDraft =
  | { ok: true; payload: DocumentPayload; amounts: InvoiceAmounts }
  | { ok: false; errors: DraftErrors };

export const parseDraft = (draft: DocumentDraft, options: TaxOption[]): ParsedDraft => {
  const errors: DraftErrors = { lines: {} };
  if (!draft.client.trim()) errors.client = "documents.errors.clientRequired";

  const discount = parseDiscount(draft.discount, draft.currency);
  if (discount === undefined) errors.discount = "documents.errors.discount";

  // A trailing empty row is a leftover, not a mistake, unless it is the only one.
  const lines = draft.lines.filter((line, index) => !isBlank(line) || (index === 0 && draft.lines.every(isBlank)));
  const items = lines.map((line): LineInput => {
    const qty = parseQuantity(line.qty);
    const price = parseMoneyInput(line.price, draft.currency);
    const lineDiscount = parseDiscount(line.discount, draft.currency);
    const problems = {
      ...(line.name.trim() ? {} : { name: "documents.errors.itemName" as const }),
      ...(qty === null ? { qty: "documents.errors.quantity" as const } : {}),
      ...(price === null ? { price: "documents.errors.price" as const } : {}),
      ...(lineDiscount === undefined ? { discount: "documents.errors.discount" as const } : {}),
    };
    if (Object.keys(problems).length > 0) errors.lines[line.key] = problems;
    return {
      name: line.name.trim(),
      qty: qty ?? 0,
      price: price ?? 0,
      ...(lineDiscount ? { discount: lineDiscount } : {}),
      ...(line.taxes === "document" ? {} : { taxes: line.taxes === "none" ? [] : resolveTaxes(line.taxes.split("|"), options) }),
    };
  });

  if (errors.client || errors.discount || Object.keys(errors.lines).length > 0) return { ok: false, errors };

  const taxes = resolveTaxes(draft.taxes, options);
  try {
    const amounts = calculateInvoice({ items, taxes, taxInclusive: draft.taxInclusive, discount });
    return {
      ok: true,
      amounts,
      payload: {
        client: draft.client.trim(),
        clientId: draft.clientId,
        currency: draft.currency,
        items,
        taxes,
        taxInclusive: draft.taxInclusive,
        discount: discount ?? null,
        notes: draft.notes.trim() || null,
      },
    };
  } catch (error) {
    if (error instanceof InvoiceAmountError) return { ok: false, errors: { lines: {}, form: "documents.errors.tooLarge" } };
    throw error;
  }
};

/** Totals while typing: fields that do not parse yet count as zero. */
export const previewAmounts = (draft: DocumentDraft, options: TaxOption[]): InvoiceAmounts | null => {
  try {
    return calculateInvoice({
      items: draft.lines.map((line) => ({
        name: line.name,
        qty: parseQuantity(line.qty) ?? 0,
        price: parseMoneyInput(line.price, draft.currency) ?? 0,
        discount: parseDiscount(line.discount, draft.currency) ?? null,
        taxes: line.taxes === "document" ? null : line.taxes === "none" ? [] : resolveTaxes(line.taxes.split("|"), options),
      })),
      taxes: resolveTaxes(draft.taxes, options),
      taxInclusive: draft.taxInclusive,
      discount: parseDiscount(draft.discount, draft.currency) ?? null,
    });
  } catch {
    return null;
  }
};
