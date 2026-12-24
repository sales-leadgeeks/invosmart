import type { InvoiceRow } from "@/lib/db";
import { readLineItems } from "@/lib/invoices/documents";
import type { Discount, LineInput, TaxRef } from "@/lib/invoices/calculate";
import { fitsCurrency, MAX_MONEY, toMajorUnits, toMinorUnits, type MoneyTotal } from "@/lib/money";
import { readTaxLines } from "@/lib/tax";
import type { ApiInvoiceItem } from "@/lib/api-v1/schemas";

/**
 * The /api/v1 contract speaks major units (USD 10.50 is 10.5), as it did when
 * amounts were stored that way. This file is the only place v1 amounts are
 * converted from and to the minor units used inside the app.
 */
export class ApiAmountError extends Error {}

const toMinor = (amount: number, currency: string, field: string): number => {
  if (!fitsCurrency(amount, currency)) throw new ApiAmountError(`${field} has more decimals than ${currency} allows`);
  const minor = toMinorUnits(amount, currency);
  if (minor > MAX_MONEY) throw new ApiAmountError(`${field} is too large`);
  return minor;
};

export const fromApiItems = (items: ApiInvoiceItem[], currency: string): LineInput[] =>
  items.map((item, index) => ({ name: item.name, qty: item.qty, price: toMinor(item.price, currency, `items[${index}].price`) }));

/**
 * v1 can change the currency alone. Integrations see major units, so the
 * numbers they see stay and are read in the new currency.
 */
export const redenominateItems = (items: LineInput[], from: string, to: string): LineInput[] =>
  items.map((item, index) => ({
    ...item,
    price: toMinor(toMajorUnits(item.price, from), to, `items[${index}].price`),
    ...(item.discount?.type === "AMOUNT"
      ? { discount: { ...item.discount, value: toMinor(toMajorUnits(item.discount.value, from), to, `items[${index}].discount`) } }
      : {}),
  }));

/** v1 has one optional rate; the app stores named rates in basis points. */
export const fromApiTaxRate = (taxRate: number): TaxRef[] => {
  const rateBps = Math.round(taxRate * 10_000);
  return rateBps > 0 ? [{ name: "Tax", rateBps }] : [];
};

const toApiDiscount = (discount: Discount | null | undefined, currency: string) =>
  discount
    ? { type: discount.type, value: discount.type === "PERCENT" ? discount.value / 100 : toMajorUnits(discount.value, currency) }
    : null;

export const toApiInvoice = (invoice: InvoiceRow) => {
  const major = (amount: number) => toMajorUnits(amount, invoice.currency);
  return {
    id: invoice.id,
    number: invoice.number,
    client: invoice.client,
    clientId: invoice.clientId,
    items: readLineItems(invoice.items).map(({ name, qty, price, discount }) => ({
      name,
      qty,
      price: major(price),
      ...(discount ? { discount: toApiDiscount(discount, invoice.currency) } : {}),
    })),
    // subtotal + tax - discount is the total for every invoice, also when its
    // prices include tax.
    subtotal: major(invoice.taxInclusive ? invoice.subtotal - invoice.tax : invoice.subtotal),
    discount: major(invoice.discount),
    tax: major(invoice.tax),
    total: major(invoice.total),
    taxInclusive: invoice.taxInclusive,
    taxes: readTaxLines(invoice).map(({ name, rateBps, base, amount }) => ({
      name,
      rate: rateBps / 10_000,
      base: major(base),
      amount: major(amount),
    })),
    status: invoice.status,
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt,
    paidAt: invoice.paidAt,
    emailedAt: invoice.emailedAt,
    notes: invoice.notes,
    currency: invoice.currency,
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
