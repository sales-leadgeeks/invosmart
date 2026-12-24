import { AlertTriangle, ArrowRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { StatusBadge } from "@/components/invoices/StatusBadge";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui/Card";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { toCalendarDate, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { markOverdueInvoices } from "@/lib/invoices";
import { balanceDue } from "@/lib/invoices/ledger";
import { countInvoicesByStatus } from "@/lib/invoices/list";
import { loadAppPage } from "@/lib/invoices/page-data";
import { outstandingByCurrency, paymentsByCurrency } from "@/lib/invoices/revenue";
import { formatMoney } from "@/lib/money";
import { availableCheckoutProviders } from "@/lib/payments/checkout";

import { SetupChecklist } from "./SetupChecklist";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.dashboard") };
}

export default async function DashboardPage() {
  const { t, format, scope, settings, session, can } = await loadAppPage();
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
  const create = can("write") ? (
    <ButtonLink href="/app/invoices/new" icon={<Plus className="size-4" aria-hidden />}>
      {t("nav.newInvoice")}
    </ButtonLink>
  ) : null;
  const tiles = [
    { label: t("dashboard.receivedThisMonth"), href: "/app/receipts", totals: received },
    { label: t("dashboard.outstanding"), href: "/app/invoices?status=SENT", totals: outstanding },
    { label: t("dashboard.overdue"), href: "/app/invoices?status=OVERDUE", totals: overdue, note: t("dashboard.invoiceCount", { count: counts.OVERDUE }) },
  ];

  return (
    <>
      <PageHeader title={t("dashboard.greeting", { name: session.user?.name || settings.name })} description={settings.name} />
      {setup ? (
        <SetupChecklist
          workspaceId={settings.id}
          done={{
            business: Boolean(settings.address),
            payment: Boolean(settings.paymentInstructions) || availableCheckoutProviders(currency).length > 0,
            client: client !== null,
            invoice: counts.ALL > 0,
            sent: counts.ALL > counts.DRAFT,
          }}
        />
      ) : null}

      <dl className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {tiles.map(({ label, href, totals, note }) => (
          <Card key={label}>
            <CardBody>
              <dt className="text-sm text-muted">
                <Link href={href} className="underline-offset-2 hover:underline">
                  {label}
                </Link>
              </dt>
              <dd className="mt-1 text-base font-semibold sm:text-xl">
                <MoneyTotals totals={totals} emptyCurrency={currency} />
              </dd>
              {note ? <dd className="mt-0.5 text-xs text-muted">{note}</dd> : null}
            </CardBody>
          </Card>
        ))}
        <Card>
          <CardBody>
            <dt className="text-sm text-muted">
              <Link href="/app/invoices?status=DRAFT" className="underline-offset-2 hover:underline">
                {t("dashboard.drafts")}
              </Link>
            </dt>
            <dd className="mt-1 text-base font-semibold sm:text-xl tabular-nums">{format.number(counts.DRAFT)}</dd>
          </CardBody>
        </Card>
      </dl>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="min-w-0">
          <CardHeader
            title={t("dashboard.recentInvoices")}
            actions={
              counts.ALL > 0 ? (
                <Link href="/app/invoices" className="inline-flex items-center gap-1 text-sm text-primary-ink underline-offset-2 hover:underline">
                  {t("dashboard.viewAll")}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              ) : null
            }
          />
          {recentInvoices.length === 0 ? (
            <EmptyState title={t("invoices.empty")} description={t("invoices.emptyDescription")} action={create} />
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
                    <Td className="whitespace-nowrap font-medium">
                      <Link href={`/app/invoices/${invoice.id}`} className="text-primary-ink underline-offset-2 hover:underline">
                        {invoice.number}
                      </Link>
                      <span className="block max-w-32 truncate text-xs font-normal text-muted sm:hidden">{invoice.client}</span>
                    </Td>
                    <Td className="min-w-36 max-sm:hidden">{invoice.client}</Td>
                    <Td className="whitespace-nowrap text-muted max-md:hidden">{format.date(invoice.dueAt)}</Td>
                    <Td>
                      <StatusBadge status={invoice.status} partiallyPaid={invoice.paid > 0} />
                    </Td>
                    <Td numeric className="whitespace-nowrap font-medium">
                      {formatMoney(invoice.total, invoice.currency)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader title={t("dashboard.needsAttention")} />
          {overdueInvoices.length === 0 ? (
            <CardBody className="text-sm text-muted">{t("dashboard.nothingOverdue")}</CardBody>
          ) : (
            <ul className="divide-y divide-line">
              {overdueInvoices.map((invoice) => (
                <li key={invoice.id} className="flex items-start gap-3 px-4 py-3 text-sm sm:px-5">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link href={`/app/invoices/${invoice.id}`} className="font-medium underline-offset-2 hover:underline">
                      {invoice.client}
                    </Link>
                    <p className="text-muted">{t("dashboard.dueOn", { date: format.date(invoice.dueAt) })}</p>
                  </div>
                  <span className="whitespace-nowrap font-medium tabular-nums">{formatMoney(balanceDue(invoice), invoice.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
