import type { Metadata } from "next";
import Link from "next/link";

import { Travel } from "@/components/motion/Travel";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { ButtonLink } from "@/components/ui/Button";
import { Figure, MoneyTotals } from "@/components/ui/MoneyTotals";
import { EmptyState, Section, SectionHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { toCalendarDate, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { markOverdueInvoices } from "@/lib/invoices";
import { balanceDue } from "@/lib/invoices/ledger";
import { countInvoicesByStatus } from "@/lib/invoices/list";
import { loadAppPage } from "@/lib/invoices/page-data";
import { outstandingByCurrency, paymentsByCurrency } from "@/lib/invoices/revenue";
import { formatMoney, type MoneyTotal } from "@/lib/money";
import { availableCheckoutProviders } from "@/lib/payments/checkout";

import { SetupChecklist } from "./SetupChecklist";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.dashboard") };
}

export default async function DashboardPage() {
  const { t, format, scope, settings, can } = await loadAppPage();
  const setup = can("manage_workspace") && !settings.setupSkipped;
  const now = new Date();
  await markOverdueInvoices(db, scope, now);
  const monthStart = toInstant(`${toCalendarDate(now, settings.timeZone).slice(0, 8)}01`, settings.timeZone);

  const [counts, received, outstanding, overdue, overdueInvoices, recentInvoices, client] = await Promise.all([
    countInvoicesByStatus(db, scope),
    paymentsByCurrency(db, { invoice: scope, paidAt: { gte: monthStart } }),
    outstandingByCurrency(db, scope),
    outstandingByCurrency(db, { ...scope, status: "OVERDUE" }),
    db.invoice.findMany({ where: { ...scope, status: "OVERDUE" }, orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: 5 }),
    db.invoice.findMany({ where: scope, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 8 }),
    setup ? db.client.findFirst({ where: scope, select: { id: true } }) : null,
  ]);
  const currency = settings.defaultCurrency;
  const today = toCalendarDate(now, settings.timeZone);
  const daysLate = (dueAt: Date) => Math.max(1, Math.round((Date.parse(today) - Date.parse(toCalendarDate(dueAt, settings.timeZone))) / 86_400_000));
  const amountIn = (totals: MoneyTotal[]) => totals.find((total) => total.currency === currency)?.amount ?? 0;
  const [open, late] = [amountIn(outstanding), amountIn(overdue)];
  const create = can("write") ? <ButtonLink href="/app/invoices/new">{t("nav.newInvoice")}</ButtonLink> : null;

  return (
    <>
      <h1 className="type-title mb-7">{t("dashboard.title")}</h1>

      <dl className="mb-12 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div>
          <dt className="type-label">
            <Link href="/app/reports" className="ink-link">
              {t("dashboard.outstanding")}
            </Link>
          </dt>
          <dd className="mt-1">
            <Figure totals={outstanding} first={currency} />
          </dd>
          {open > 0 ? (
            <dd aria-hidden className="mt-5 flex h-4 border border-primary-ink">
              <span className="bg-danger" style={{ width: `${(late / open) * 100}%` }} />
              <span className="hatched flex-1 shadow-none!" />
            </dd>
          ) : null}
          <dd className="mt-2">
            <dl className="flex flex-wrap justify-between gap-x-8 gap-y-2">
              <div>
                <dt className="type-label">
                  <Link href="/app/invoices?status=OVERDUE" className="ink-link font-semibold text-danger">
                    {t("dashboard.overdue")}
                  </Link>
                </dt>
                <dd className="text-lg font-semibold">
                  <MoneyTotals totals={overdue} emptyCurrency={currency} />
                </dd>
              </div>
              <div className="sm:text-right">
                <dt className="type-label">{t("dashboard.notDue")}</dt>
                <dd className="text-lg font-semibold">
                  <MoneyTotals
                    totals={outstanding.map((total) => ({ ...total, amount: total.amount - (overdue.find((entry) => entry.currency === total.currency)?.amount ?? 0) })).filter(({ amount }) => amount > 0)}
                    emptyCurrency={currency}
                  />
                </dd>
              </div>
            </dl>
          </dd>
        </div>
        <div className="flex gap-x-12 gap-y-6 border-line max-lg:border-t max-lg:pt-5 max-sm:justify-between lg:flex-col lg:border-l lg:pl-8">
          <div>
            <dt className="type-label">
              <Link href="/app/receipts" className="ink-link">
                {t("dashboard.receivedThisMonth")}
              </Link>
            </dt>
            <dd className="mt-0.5 text-2xl font-bold [font-stretch:82%]">
              <MoneyTotals totals={received} emptyCurrency={currency} />
            </dd>
          </div>
          <div>
            <dt className="type-label">
              <Link href="/app/invoices?status=DRAFT" className="ink-link">
                {t("dashboard.drafts")}
              </Link>
            </dt>
            <dd className="mt-0.5 text-2xl font-bold tabular-nums [font-stretch:82%]">{format.number(counts.DRAFT)}</dd>
          </div>
        </div>
      </dl>

      {setup ? (
        <SetupChecklist
          workspaceId={settings.id}
          done={{
            business: Boolean(settings.address),
            payment: Boolean(settings.paymentInstructions) || availableCheckoutProviders({ currency, organizationId: settings.id }).length > 0,
            client: client !== null,
            invoice: counts.ALL > 0,
            sent: counts.ALL > counts.DRAFT,
          }}
        />
      ) : null}

      <Section className="mb-12">
        <SectionHeader title={t("dashboard.needsAttention")} />
        {overdueInvoices.length === 0 ? (
          <p className="border-t border-line py-4 text-muted">{t("dashboard.nothingOverdue")}</p>
        ) : (
          <ol>
            {overdueInvoices.map((invoice) => (
              <li key={invoice.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-line py-3 last:border-b sm:grid-cols-[minmax(0,1fr)_8rem_7rem_10rem]">
                <Link href={`/app/invoices/${invoice.id}`} className="ink-link justify-self-start text-lg font-semibold">
                  {invoice.client}
                </Link>
                <span className="tabular-nums max-sm:order-3">{invoice.number}</span>
                <span className="font-semibold tabular-nums text-danger max-sm:order-4 sm:text-right">{t("dashboard.daysLate", { days: invoice.dueAt ? daysLate(invoice.dueAt) : 0 })}</span>
                <span className="whitespace-nowrap text-right text-lg font-bold tabular-nums [font-stretch:88%] max-sm:order-2">{formatMoney(balanceDue(invoice), invoice.currency)}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section>
        <SectionHeader
          title={t("dashboard.recentInvoices")}
          actions={
            counts.ALL > 0 ? (
              <Link href="/app/invoices" className="ink-link">
                {t("dashboard.viewAll")}
              </Link>
            ) : null
          }
        />
        {recentInvoices.length === 0 ? (
          <EmptyState className="border-t" title={t("invoices.empty")} description={t("invoices.emptyDescription")} action={create} />
        ) : (
          <Table label={t("dashboard.recentInvoices")}>
            <thead>
              <tr>
                <Th>{t("invoices.number")}</Th>
                <Th className="max-sm:hidden">{t("documents.client")}</Th>
                <Th className="max-md:hidden">{t("invoices.dueDate")}</Th>
                <Th>{t("common.status")}</Th>
                <Th numeric>{t("invoices.total")}</Th>
              </tr>
            </thead>
            <tbody>
              {recentInvoices.map((invoice) => (
                <Tr key={invoice.id}>
                  <Td className="whitespace-nowrap font-medium tabular-nums">
                    <Link href={`/app/invoices/${invoice.id}`}>
                      <Travel name={`document:${invoice.id}`} className="ink-link inline-block">
                        {invoice.number}
                      </Travel>
                    </Link>
                    <span className="type-label block max-w-32 truncate sm:hidden">{invoice.client}</span>
                  </Td>
                  <Td className="min-w-36 max-sm:hidden">{invoice.client}</Td>
                  <Td className="whitespace-nowrap tabular-nums max-md:hidden">{format.date(invoice.dueAt)}</Td>
                  <Td>
                    <StatusBadge status={invoice.status} total={invoice.total} paid={invoice.paid} credited={invoice.credited} />
                  </Td>
                  <Td numeric className="whitespace-nowrap font-medium">
                    {formatMoney(invoice.total, invoice.currency)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </>
  );
}
