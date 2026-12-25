import type { Metadata } from "next";
import Link from "next/link";

import { Calendar, Coins, Envelope, NotaPad } from "@/components/art/objects";
import { Travel } from "@/components/motion/Travel";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Lottie } from "@/components/motion/Lottie";
import { ButtonLink } from "@/components/ui/Button";
import { Figure, MoneyTotals } from "@/components/ui/MoneyTotals";
import { EmptyState, SectionHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { daysLate, toCalendarDate, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { markOverdueInvoices } from "@/lib/invoices";
import { balanceDue } from "@/lib/invoices/ledger";
import { countInvoicesByStatus } from "@/lib/invoices/list";
import { loadAppPage } from "@/lib/invoices/page-data";
import { outstandingByCurrency, paymentsByCurrency } from "@/lib/invoices/revenue";
import { formatMoney, type MoneyTotal } from "@/lib/money";
import { availableCheckoutProviders } from "@/lib/payments/checkout";

import { Guide, Scene } from "./Scene";
import { nextStep, SETUP_STEPS } from "./setup";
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
  const amountIn = (totals: MoneyTotal[]) => totals.find((total) => total.currency === currency)?.amount ?? 0;
  const [open, late] = [amountIn(outstanding), amountIn(overdue)];
  const done = {
    business: Boolean(settings.address),
    payment: Boolean(settings.paymentInstructions) || availableCheckoutProviders({ currency, organizationId: settings.id }).length > 0,
    client: client !== null,
    invoice: counts.ALL > 0,
    sent: counts.ALL > counts.DRAFT,
  };
  const step = setup ? nextStep(done) : undefined;
  // One thing to do next: the invoice that is late the longest, else the next step of the setup, else a new invoice.
  const [first] = overdueInvoices;
  const next = first ? `invoice:${first.id}` : step ? `setup:${step}` : can("write") ? "new" : null;

  return (
    <Scene next={next} done={setup ? SETUP_STEPS.filter((entry) => done[entry.step]).map((entry) => entry.step) : []}>
      <h1 className="type-title mb-8">{t("dashboard.title")}</h1>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 max-sm:-mx-2">
        <section aria-label={t("dashboard.title")} className="card relative grid gap-x-8 gap-y-6 p-4 sm:p-8 lg:grid-cols-[minmax(0,1fr)_3px_15rem]">
          {/* Where the guide sits before it flies: on the edge of the card, above everything that can be read. */}
          <span data-seat aria-hidden className="absolute bottom-[calc(100%-0.75rem)] right-10 h-13 w-11" />
          <dl>
            <dt className="type-label">
              <Link href="/app/reports" className="ink-link">
                {t("dashboard.outstanding")}
              </Link>
            </dt>
            <dd className="mt-1">
              <Figure totals={outstanding} first={currency} counted={currency} />
            </dd>
            {open > 0 ? (
              // Each amount has its own part of the bar, and both fill at the same time.
              <dd aria-hidden className="mt-6 flex h-6 gap-1 overflow-hidden rounded-lg">
                {late > 0 ? (
                  <span className="min-w-1.5 bg-danger/18" style={{ width: `${(late / open) * 100}%` }}>
                    <span data-fill className="block h-full bg-danger" />
                  </span>
                ) : null}
                {open > late ? (
                  <span className="flex-1 bg-overlay/14">
                    <span data-fill className="block h-full bg-primary-fill" />
                  </span>
                ) : null}
              </dd>
            ) : null}
            <dd className="mt-3">
              <dl className="flex flex-wrap justify-between gap-x-8 gap-y-3">
                <div>
                  <dt className="type-label">
                    <Link href="/app/invoices?status=OVERDUE" className="ink-link font-semibold text-danger">
                      {t("dashboard.overdue")}
                    </Link>
                  </dt>
                  <dd className="text-xl font-bold font-narrow sm:text-2xl">
                    <MoneyTotals totals={overdue} emptyCurrency={currency} counted={currency} />
                  </dd>
                </div>
                <div className="sm:text-right">
                  <dt className="type-label">{t("dashboard.notDue")}</dt>
                  <dd className="text-xl font-bold font-narrow sm:text-2xl">
                    <MoneyTotals
                      totals={outstanding.map((total) => ({ ...total, amount: total.amount - (overdue.find((entry) => entry.currency === total.currency)?.amount ?? 0) })).filter(({ amount }) => amount > 0)}
                      emptyCurrency={currency}
                      counted={currency}
                    />
                  </dd>
                </div>
              </dl>
            </dd>
          </dl>

          <span aria-hidden className="perforated-y max-lg:hidden" />
          <span aria-hidden className="perforated-x lg:hidden" />

          <div className="flex items-start justify-between gap-6 lg:flex-col">
            <dl className="flex flex-1 gap-x-10 gap-y-5 max-sm:justify-between lg:flex-col">
              <div>
                <dt className="type-label">
                  <Link href="/app/receipts" className="ink-link">
                    {t("dashboard.receivedThisMonth")}
                  </Link>
                </dt>
                <dd className="text-lg font-semibold">
                  <MoneyTotals totals={received} emptyCurrency={currency} />
                </dd>
              </div>
              <div>
                <dt className="type-label">
                  <Link href="/app/invoices?status=DRAFT" className="ink-link">
                    {t("dashboard.drafts")}
                  </Link>
                </dt>
                <dd className="text-lg font-semibold tabular-nums">{format.number(counts.DRAFT)}</dd>
              </div>
            </dl>
            {/* The same in one picture: something is late, something is on its way, everything has arrived, or nothing was sent yet. */}
            <div className="moves w-28 self-end max-sm:hidden">{late > 0 ? <Calendar /> : open > 0 ? <Envelope /> : counts.ALL > counts.DRAFT ? <Coins /> : <NotaPad />}</div>
          </div>

          {first ? null : (
            <div data-next={next === "new" ? next : undefined} className="moves flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line pt-5 lg:col-span-full">
              <p className="text-muted">{t("dashboard.nothingOverdue")}</p>
              {next === "new" ? (
                <span className="flex items-center gap-3">
                  <Guide />
                  <ButtonLink href="/app/invoices/new" className="rounded-xl!" data-press>
                    {t("nav.newInvoice")}
                  </ButtonLink>
                </span>
              ) : null}
            </div>
          )}
        </section>

        {step ? <SetupChecklist workspaceId={settings.id} done={done} leads={!first} /> : null}

        {first ? (
          <section className="card p-4 sm:p-8">
            <SectionHeader title={t("dashboard.needsAttention")} className="pt-0!" />
            <ol>
              {overdueInvoices.map((invoice) => {
                const days = t("dashboard.daysLate", { days: invoice.dueAt ? daysLate(invoice.dueAt, now, settings.timeZone) : 0 });
                const amount = formatMoney(balanceDue(invoice), invoice.currency);
                return invoice === first ? (
                  <li key={invoice.id} data-next={next} className="moves grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 border-t border-line py-4 lg:grid-cols-[minmax(0,1fr)_10rem_auto]">
                    <div className="min-w-0">
                      <p className="text-xl font-bold font-narrow">{invoice.client}</p>
                      <p className="flex flex-wrap gap-x-4">
                        <span className="tabular-nums">{invoice.number}</span>
                        <span className="font-semibold tabular-nums text-danger">{days}</span>
                      </p>
                    </div>
                    <p className="whitespace-nowrap text-right text-xl font-bold tabular-nums font-narrow">{amount}</p>
                    <span className="flex items-center gap-3 max-lg:col-span-full max-lg:mt-2">
                      <Guide />
                      <ButtonLink href={`/app/invoices/${invoice.id}`} className="rounded-xl! max-sm:flex-1" data-press>
                        {t("dashboard.openInvoice")}
                        <span className="sr-only"> {invoice.number}</span>
                      </ButtonLink>
                    </span>
                  </li>
                ) : (
                  <li key={invoice.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-line py-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_10rem]">
                    <Link href={`/app/invoices/${invoice.id}`} className="ink-link justify-self-start font-semibold">
                      {invoice.client}
                    </Link>
                    <span className="tabular-nums max-sm:order-3">{invoice.number}</span>
                    <span className="whitespace-nowrap text-right tabular-nums text-danger max-sm:order-4">{days}</span>
                    <span className="whitespace-nowrap text-right font-bold tabular-nums max-sm:order-2">{amount}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : null}

        <section className="card p-4 sm:p-8">
          <SectionHeader
            title={t("dashboard.recentInvoices")}
            className="pt-0!"
            actions={
              counts.ALL > 0 ? (
                <Link href="/app/invoices" className="ink-link">
                  {t("dashboard.viewAll")}
                </Link>
              ) : null
            }
          />
          {recentInvoices.length === 0 ? (
            <EmptyState
              art={<Lottie name="sleeping-nota" />}
              title={t("invoices.empty")}
              description={t("invoices.emptyDescription")}
              action={
                can("write") ? (
                  <ButtonLink href="/app/invoices/new" variant="secondary" className="rounded-xl!">
                    {t("nav.newInvoice")}
                  </ButtonLink>
                ) : null
              }
              className="border-b-0"
            />
          ) : (
            <Table label={t("dashboard.recentInvoices")}>
              <thead>
                <tr>
                  <Th>{t("invoices.number")}</Th>
                  <Th className="max-sm:hidden">{t("documents.client")}</Th>
                  <Th className="max-md:hidden">{t("invoices.dueDate")}</Th>
                  <Th className="max-sm:hidden">{t("common.status")}</Th>
                  <Th numeric>{t("invoices.total")}</Th>
                </tr>
              </thead>
              <tbody>
                {recentInvoices.map((invoice) => (
                  <Tr key={invoice.id}>
                    <Td className="whitespace-nowrap font-medium tabular-nums">
                      <Link href={`/app/invoices/${invoice.id}`}>
                        <Travel oneWay name={`document:${invoice.id}`} className="ink-link inline-block">
                          {invoice.number}
                        </Travel>
                      </Link>
                      <span className="type-label block max-w-40 truncate sm:hidden">{invoice.client}</span>
                    </Td>
                    <Td className="min-w-36 max-sm:hidden">{invoice.client}</Td>
                    <Td className="whitespace-nowrap tabular-nums max-md:hidden">{format.date(invoice.dueAt)}</Td>
                    <Td className="max-sm:hidden">
                      <StatusBadge status={invoice.status} total={invoice.total} paid={invoice.paid} credited={invoice.credited} />
                    </Td>
                    <Td numeric className="whitespace-nowrap font-medium">
                      {formatMoney(invoice.total, invoice.currency)}
                      {/* A phone has no room for a column of its own. */}
                      <span className="flex justify-end sm:hidden">
                        <StatusBadge status={invoice.status} total={invoice.total} paid={invoice.paid} credited={invoice.credited} />
                      </span>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </section>
      </div>
    </Scene>
  );
}
