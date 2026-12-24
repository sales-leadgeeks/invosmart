import { db } from "@/lib/db";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { InvoiceStatusEnum, parseInvoiceStatus } from "@/lib/schemas";

export type RevenueInsight = {
  /** Every amount below is in this currency; other currencies are not included. */
  currency: string;
  /** Currencies the workspace has invoiced in, most used first. */
  currencies: string[];
  months: string[];
  revenue: number[];
  paid: number[];
  overdue: number[];
  topClient: { client: string; averageDays: number } | null;
  overdueClients: string[];
};

const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "short" });

const getMonthKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}`;

type AnalyticsInvoiceRecord = {
  total: number;
  status: unknown;
  issuedAt: Date | string;
  client: string;
  paidAt: Date | string | null;
};

const calculateMonthsRange = (): {
  startDate: Date;
  months: string[];
  monthIndex: Map<string, number>;
} => {
  const now = new Date();
  const months: string[] = [];
  const monthIndex = new Map<string, number>();

  for (let offset = 5; offset >= 0; offset -= 1) {
    const current = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = getMonthKey(current);
    monthIndex.set(key, months.length);
    months.push(monthFormatter.format(current));
  }

  const startDate = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  return { startDate, months, monthIndex };
};

const daysBetween = (start: Date, end: Date) => {
  const millisPerDay = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / millisPerDay));
};

/** Set by the caller from `workspaceScope()`; never from request input. */
export type InvoiceScope = { organizationId: string } | { userId: string };

/** The workspace's invoice currencies, most used first. */
export const getInvoiceCurrencies = async (scope: InvoiceScope): Promise<string[]> => {
  const groups = await db.invoice.groupBy({
    by: ["currency"],
    where: scope,
    _count: { _all: true },
  });
  return groups
    .sort((a, b) => b._count._all - a._count._all || a.currency.localeCompare(b.currency))
    .map((group) => group.currency);
};

/** The requested currency when the workspace uses it, else its most used one. */
export const pickCurrency = (currencies: string[], requested?: string | null): string => {
  const code = requested?.trim().toUpperCase();
  return (code && currencies.includes(code) ? code : currencies[0]) ?? DEFAULT_CURRENCY;
};

export const getRevenueInsight = async (
  scope: InvoiceScope,
  requestedCurrency?: string | null,
): Promise<RevenueInsight> => {
  const currencies = await getInvoiceCurrencies(scope);
  const currency = pickCurrency(currencies, requestedCurrency);
  const { startDate, months, monthIndex } = calculateMonthsRange();
  const revenue = Array<number>(months.length).fill(0);
  const paid = Array<number>(months.length).fill(0);
  const overdue = Array<number>(months.length).fill(0);

  const invoices = await db.invoice.findMany({
    where: {
      ...scope,
      currency,
      issuedAt: { gte: startDate },
    },
    select: {
      total: true,
      status: true,
      issuedAt: true,
      client: true,
      paidAt: true,
    },
  });

  const invoiceRecords = invoices as AnalyticsInvoiceRecord[];

  const paymentSpeed = new Map<string, { totalDays: number; count: number }>();
  const overdueClients = new Set<string>();

  invoiceRecords.forEach((invoice) => {
    const status = parseInvoiceStatus(invoice.status);
    const issuedDate = invoice.issuedAt instanceof Date ? invoice.issuedAt : new Date(invoice.issuedAt);
    const monthKey = getMonthKey(issuedDate);
    const index = monthIndex.get(monthKey);

    if (typeof index === "number") {
      if (status === InvoiceStatusEnum.enum.PAID) {
        revenue[index] += invoice.total;
        paid[index] += 1;
      }

      if (status === InvoiceStatusEnum.enum.OVERDUE) {
        overdue[index] += 1;
        overdueClients.add(invoice.client);
      }
    }

    if (status === InvoiceStatusEnum.enum.PAID && invoice.paidAt) {
      const paidDate = invoice.paidAt instanceof Date ? invoice.paidAt : new Date(invoice.paidAt);
      const speed = daysBetween(issuedDate, paidDate);
      const entry = paymentSpeed.get(invoice.client) ?? { totalDays: 0, count: 0 };
      entry.totalDays += speed;
      entry.count += 1;
      paymentSpeed.set(invoice.client, entry);
    }

    if (status === InvoiceStatusEnum.enum.OVERDUE) {
      overdueClients.add(invoice.client);
    }
  });

  let topClient: RevenueInsight["topClient"] = null;

  paymentSpeed.forEach((value, client) => {
    const averageDays = value.count ? value.totalDays / value.count : Number.POSITIVE_INFINITY;

    if (!topClient || averageDays < topClient.averageDays) {
      topClient = { client, averageDays: Number(averageDays.toFixed(1)) };
    }
  });

  return {
    currency,
    currencies,
    months,
    revenue,
    paid,
    overdue,
    topClient,
    overdueClients: Array.from(overdueClients).sort(),
  };
};
