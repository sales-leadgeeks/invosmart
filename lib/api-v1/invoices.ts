import type { InvoiceRow } from "@/lib/db";
import { readDocumentContent, readLineItems, type StoredDocument } from "@/lib/invoices/documents";
import type { Discount, LineInput, TaxLine, TaxRef } from "@/lib/invoices/calculate";
import { balanceDue } from "@/lib/invoices/ledger";
import { fitsCurrency, MAX_MONEY, toMajorUnits, toMinorUnits, type MoneyTotal } from "@/lib/money";
import { readTaxLines } from "@/lib/tax";
import type { ApiDocumentInput, ApiInvoiceItem } from "@/lib/api-v1/schemas";

/**
 * The /api/v1 contract speaks major units (USD 10.50 is 10.5), as it did when
 * amounts were stored that way. This file is the only place v1 amounts are
 * converted from and to the minor units used inside the app.
 */
export class ApiAmountError extends Error {}

/** Reads an amount from a request. */
export const fromApiAmount = (amount: number, currency: string, field: string): number => {
  if (!fitsCurrency(amount, currency)) throw new ApiAmountError(`${field} has more decimals than ${currency} allows`);
  const minor = toMinorUnits(amount, currency);
  if (minor > MAX_MONEY) throw new ApiAmountError(`${field} is too large`);
  return minor;
};

const fromApiTaxes = (taxes: Array<{ name: string; rate: number }>): TaxRef[] => taxes.map(({ name, rate }) => ({ name, rateBps: Math.round(rate * 10_000) }));

const fromApiDiscount = ({ type, value }: NonNullable<ApiDocumentInput["discount"]>, currency: string, field: string): Discount =>
  type === "PERCENT" ? { type, value: Math.round(value * 100) } : { type, value: fromApiAmount(value, currency, field) };

export const fromApiItems = (items: ApiInvoiceItem[], currency: string): LineInput[] =>
  items.map(({ name, qty, price, discount, taxes }, index) => ({
    name,
    qty,
    price: fromApiAmount(price, currency, `items[${index}].price`),
    ...(discount ? { discount: fromApiDiscount(discount, currency, `items[${index}].discount`) } : {}),
    ...(taxes ? { taxes: fromApiTaxes(taxes) } : {}),
  }));

/**
 * v1 can change the currency alone. Integrations see major units, so the
 * numbers they see stay and are read in the new currency.
 */
export const redenominate = ({ items, discount }: { items: LineInput[]; discount?: Discount | null }, from: string, to: string) => {
  if (from === to) return {};
  const read = (reduction: Discount, field: string): Discount =>
    reduction.type === "AMOUNT" ? { ...reduction, value: fromApiAmount(toMajorUnits(reduction.value, from), to, field) } : reduction;
  return {
    items: items.map((item, index) => ({
      ...item,
      price: fromApiAmount(toMajorUnits(item.price, from), to, `items[${index}].price`),
      ...(item.discount ? { discount: read(item.discount, `items[${index}].discount`) } : {}),
    })),
    ...(discount ? { discount: read(discount, "discount") } : {}),
  };
};

/** v1 has one optional rate; the app stores named rates in basis points. */
export const fromApiTaxRate = (taxRate: number): TaxRef[] => {
  const rateBps = Math.round(taxRate * 10_000);
  return rateBps > 0 ? [{ name: "Tax", rateBps }] : [];
};

const toApiDiscount = (discount: Discount | null | undefined, currency: string) =>
  discount
    ? { type: discount.type, value: discount.type === "PERCENT" ? discount.value / 100 : toMajorUnits(discount.value, currency) }
    : null;

const toApiItems = (items: LineInput[], currency: string) =>
  items.map(({ name, qty, price, discount, taxes }) => ({
    name,
    qty,
    price: toMajorUnits(price, currency),
    ...(discount ? { discount: toApiDiscount(discount, currency) } : {}),
    ...(taxes ? { taxes: taxes.map(({ name: tax, rateBps }) => ({ name: tax, rate: rateBps / 10_000 })) } : {}),
  }));

const toApiTaxes = (taxes: TaxLine[], currency: string) =>
  taxes.map(({ name, rateBps, base, amount }) => ({ name, rate: rateBps / 10_000, base: toMajorUnits(base, currency), amount: toMajorUnits(amount, currency) }));

type DocumentContent<Input> = Omit<Input, "items" | "taxes" | "taxRate" | "discount"> &
  (Input extends { items: ApiInvoiceItem[] } ? { items: LineInput[] } : { items?: LineInput[] }) & { taxes?: TaxRef[]; discount?: Discount | null };

/** Turns the given fields into what the services take; amounts are read in `currency`. */
export const fromApiDocument = <Input extends Partial<ApiDocumentInput>>(input: Input, currency: string): DocumentContent<Input> => {
  const { items, taxes, taxRate, discount, ...rest } = input;
  return {
    ...rest,
    ...(items ? { items: fromApiItems(items, currency) } : {}),
    ...(taxes ? { taxes: fromApiTaxes(taxes) } : {}),
    ...(taxRate !== undefined && !taxes ? { taxes: fromApiTaxRate(taxRate) } : {}),
    ...(discount === undefined ? {} : { discount: discount && fromApiDiscount(discount, currency, "discount") }),
  } as DocumentContent<Input>;
};

export const toApiDocument = (document: StoredDocument & { discount: number; total: number; client: string; clientId: string | null; notes: string | null }) => {
  const major = (amount: number) => toMajorUnits(amount, document.currency);
  return {
    client: document.client,
    clientId: document.clientId,
    currency: document.currency,
    items: toApiItems(readLineItems(document.items), document.currency),
    // subtotal + tax - discount is the total for every document, also when its
    // prices include tax.
    subtotal: major(document.taxInclusive ? document.subtotal - document.tax : document.subtotal),
    discount: major(document.discount),
    tax: major(document.tax),
    total: major(document.total),
    taxInclusive: document.taxInclusive,
    taxes: toApiTaxes(readTaxLines(document), document.currency),
    discountRule: toApiDiscount(readDocumentContent(document).discount, document.currency),
    notes: document.notes,
  };
};

export const toApiInvoice = (invoice: InvoiceRow) => {
  const major = (amount: number) => toMajorUnits(amount, invoice.currency);
  return {
    id: invoice.id,
    number: invoice.number,
    ...toApiDocument(invoice),
    paid: major(invoice.paid),
    credited: major(invoice.credited),
    balance: major(balanceDue(invoice)),
    status: invoice.status,
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt,
    paidAt: invoice.paidAt,
    emailedAt: invoice.emailedAt,
    userId: invoice.userId,
    organizationId: invoice.organizationId,
    createdAt: invoice.createdAt,
    updatedAt: invoice.updatedAt,
  };
};

/**
 * `revenue` keeps its v1 meaning, a single number, for the client's own
 * currency only; `revenueByCurrency` has every currency. They are never added.
 */
export const toApiRevenue = (totals: MoneyTotal[], clientCurrency: string) => ({
  revenue: toMajorUnits(totals.find((total) => total.currency === clientCurrency)?.amount ?? 0, clientCurrency),
  revenueByCurrency: totals.map(({ currency, amount }) => ({ currency, amount: toMajorUnits(amount, currency) })),
});
