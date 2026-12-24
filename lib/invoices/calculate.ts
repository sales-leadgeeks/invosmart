/**
 * Invoice arithmetic. Pure and shared by the server (authoritative) and the
 * form (preview). Amounts are integer minor units (lib/money.ts); rates and
 * percentage discounts are basis points (1100 = 11%). Products are computed in
 * BigInt, so nothing is ever rounded by floating point.
 *
 * Rules:
 * - A line is qty x price minus its own discount.
 * - The invoice discount is spread over the lines in proportion to their
 *   amount, so each tax is charged on what is really billed for its lines.
 * - A tax is calculated once per rate on the sum of its lines, rounded half up.
 * - With tax-inclusive prices the tax is taken out of the price: the total
 *   equals the sum of the lines minus the discount.
 */
import { MAX_MONEY } from "@/lib/money";

export const BPS = 10_000;

export type TaxRef = { name: string; rateBps: number };

export type Discount = { type: "PERCENT" | "AMOUNT"; value: number };

export type LineInput = {
  name: string;
  qty: number;
  price: number;
  discount?: Discount | null;
  /** Taxes of this line; when absent the invoice taxes apply. */
  taxes?: TaxRef[] | null;
};

export type InvoiceAmountsInput = {
  items: LineInput[];
  taxes: TaxRef[];
  taxInclusive?: boolean;
  discount?: Discount | null;
};

/** One tax as charged: `amount` on a net `base`. Stored on the invoice. */
export type TaxLine = TaxRef & { base: number; amount: number };

export type InvoiceAmounts = {
  /** Sum of the lines as priced (including tax when prices include tax). */
  subtotal: number;
  /** Invoice-level discount; line discounts are already in the lines. */
  discount: number;
  tax: number;
  total: number;
  taxes: TaxLine[];
  /** Amount of each line after its own discount, in item order. */
  lines: number[];
};

export class InvoiceAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvoiceAmountError";
  }
}

/** round(a * b / c), half up, for non-negative integers. */
const mulDiv = (a: number, b: number, c: number): number => {
  const divisor = BigInt(c);
  return Number((BigInt(a) * BigInt(b) * BigInt(2) + divisor) / (divisor * BigInt(2)));
};

const discountOf = (amount: number, discount: Discount | null | undefined): number => {
  if (!discount) return 0;
  const value = discount.type === "PERCENT" ? mulDiv(amount, discount.value, BPS) : discount.value;
  return Math.min(value, amount);
};

/** Splits `amount` in proportion to `weights`; the parts always add up to it. */
export const allocate = (amount: number, weights: number[]): number[] => {
  const totalWeight = weights.reduce((sum, weight) => sum + BigInt(weight), BigInt(0));
  if (totalWeight === BigInt(0)) return weights.map(() => 0);
  const shares = weights.map((weight, index) => {
    const product = BigInt(amount) * BigInt(weight);
    return { index, value: Number(product / totalWeight), remainder: product % totalWeight };
  });
  let left = amount - shares.reduce((sum, share) => sum + share.value, 0);
  for (const share of [...shares].sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1))) {
    if (left === 0) break;
    share.value += 1;
    left -= 1;
  }
  return shares.map((share) => share.value);
};

const taxKey = (tax: TaxRef) => `${tax.rateBps}:${tax.name}`;

const uniqueTaxes = (taxes: TaxRef[]): TaxRef[] => [...new Map(taxes.map((tax) => [taxKey(tax), tax])).values()];

export const calculateInvoice = ({ items, taxes, taxInclusive = false, discount }: InvoiceAmountsInput): InvoiceAmounts => {
  const lines = items.map((item) => {
    const gross = item.qty * item.price;
    if (!Number.isSafeInteger(gross) || gross > MAX_MONEY) throw new InvoiceAmountError("Line amount is too large");
    return gross - discountOf(gross, item.discount);
  });
  const subtotal = lines.reduce((sum, line) => sum + line, 0);
  if (subtotal > MAX_MONEY) throw new InvoiceAmountError("Invoice amount is too large");

  const invoiceDiscount = discountOf(subtotal, discount);
  const discountShares = allocate(invoiceDiscount, lines);

  // Lines with the same set of taxes are taxed together.
  const groups = new Map<string, { taxes: TaxRef[]; amount: number }>();
  items.forEach((item, index) => {
    const lineTaxes = uniqueTaxes(item.taxes ?? taxes);
    const key = lineTaxes.map(taxKey).sort().join("|");
    const group = groups.get(key) ?? { taxes: lineTaxes, amount: 0 };
    group.amount += lines[index] - discountShares[index];
    groups.set(key, group);
  });

  const charged = new Map<string, TaxLine>();
  const charge = (tax: TaxRef, base: number, amount: number) => {
    const line = charged.get(taxKey(tax)) ?? { name: tax.name, rateBps: tax.rateBps, base: 0, amount: 0 };
    line.base += base;
    line.amount += amount;
    charged.set(taxKey(tax), line);
  };
  for (const group of groups.values()) {
    if (taxInclusive) {
      const rate = group.taxes.reduce((sum, tax) => sum + tax.rateBps, 0);
      const net = mulDiv(group.amount, BPS, BPS + rate);
      const parts = allocate(group.amount - net, group.taxes.map((tax) => tax.rateBps));
      group.taxes.forEach((tax, index) => charge(tax, net, parts[index]));
    } else {
      group.taxes.forEach((tax) => charge(tax, group.amount, 0));
    }
  }
  if (!taxInclusive) {
    for (const line of charged.values()) line.amount = mulDiv(line.base, line.rateBps, BPS);
  }

  const taxLines = [...charged.values()];
  const tax = taxLines.reduce((sum, line) => sum + line.amount, 0);
  const total = subtotal - invoiceDiscount + (taxInclusive ? 0 : tax);
  if (total > MAX_MONEY) throw new InvoiceAmountError("Invoice amount is too large");

  return { subtotal, discount: invoiceDiscount, tax, total, taxes: taxLines, lines };
};

/**
 * The part of each invoice tax that a credit of `amount` (tax included) takes
 * back. Rounding follows the running total, so credit notes that add up to the
 * invoice also add up to its taxes.
 */
export const creditedTaxes = (
  taxes: TaxLine[],
  { total, credited, amount }: { total: number; credited: number; amount: number },
): TaxLine[] => {
  if (total <= 0) return [];
  const share = (value: number) => mulDiv(value, credited + amount, total) - mulDiv(value, credited, total);
  return taxes.map((tax) => ({ ...tax, base: share(tax.base), amount: share(tax.amount) }));
};

/** "11%", "0.5%": a rate for display. */
export const formatRate = (rateBps: number): string => `${Number((rateBps / 100).toFixed(2))}%`;
