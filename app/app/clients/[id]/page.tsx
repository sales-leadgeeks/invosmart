import { Pencil, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StatementForm } from "@/components/clients/StatementForm";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, EmptyState, Notice, PageHeader } from "@/components/ui/Card";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { portalLink } from "@/lib/clients/portal";
import { billedInvoices } from "@/lib/clients/statement";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { outstandingByCurrency, receivedByCurrency } from "@/lib/invoices/revenue";
import { formatMoney } from "@/lib/money";

import { DeleteClientButton } from "./DeleteClientButton";
import { PortalCard } from "./PortalCard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("documents.client") };
}

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, format, scope, can } = await loadAppPage();
  const { id } = await params;
  const client = await db.client.findFirst({ where: { id, ...scope } });
  if (!client) notFound();

  const ofClient = { clientId: id, ...scope };
  const today = toCalendarDate(new Date(), format.timeZone);
  const [received, outstanding, invoiceCount, invoices, currencies] = await Promise.all([
    receivedByCurrency(db, ofClient),
    outstandingByCurrency(db, ofClient),
    db.invoice.count({ where: ofClient }),
    db.invoice.findMany({ where: ofClient, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10 }),
    db.invoice.groupBy({ by: ["currency"], where: billedInvoices(scope, id), orderBy: { currency: "asc" } }),
  ]);
  const facts: Array<[string, string | null]> = [
    [t("common.email"), client.email],
    [t("clients.form.phone"), client.phone],
    [t("clients.form.address"), client.address],
    [t("clients.form.taxId"), client.taxId],
    [t("documents.currency"), client.currency],
    [t("clients.form.notes"), client.notes],
  ];
  const create = can("write") ? (
    <ButtonLink href={`/app/invoices/new?client=${client.id}`} icon={<Plus className="size-4" aria-hidden />}>
      {t("nav.newInvoice")}
    </ButtonLink>
  ) : null;

  return (
    <>
      <PageHeader
        title={client.name}
        description={client.company && client.company !== client.name ? client.company : undefined}
        actions={
          can("write") ? (
            <>
              {create}
              <ButtonLink href={`/app/clients/${client.id}/edit`} variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>
                {t("common.edit")}
              </ButtonLink>
              {invoiceCount === 0 ? <DeleteClientButton id={client.id} name={client.name} /> : null}
            </>
          ) : null
        }
      />
      {client.emailProblem ? (
        <Notice tone="warning" className="mb-5" title={t(client.emailProblem === "complained" ? "clients.emailComplained" : "clients.emailBounced")}>
          {t(client.emailProblem === "complained" ? "clients.emailComplainedHint" : "clients.emailProblemHint")}
        </Notice>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            {[
              { label: t("clients.received"), totals: received },
              { label: t("dashboard.outstanding"), totals: outstanding },
            ].map(({ label, totals }) => (
              <Card key={label}>
                <CardBody>
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="mt-1 text-xl font-semibold">
                    <MoneyTotals totals={totals} emptyCurrency={client.currency} />
                  </dd>
                </CardBody>
              </Card>
            ))}
          </dl>
          <Card>
            <CardHeader
              title={t("dashboard.recentInvoices")}
              actions={
                invoiceCount > 0 ? (
                  <Link href={`/app/invoices?client=${client.id}`} className="text-sm text-primary-ink underline-offset-2 hover:underline">
                    {t("clients.allInvoices", { count: format.number(invoiceCount) })}
                  </Link>
                ) : null
              }
            />
            {invoices.length === 0 ? (
              <EmptyState title={t("clients.noInvoices")} action={create} />
            ) : (
              <Table label={t("dashboard.recentInvoices")}>
                <thead>
                  <tr>
                    <Th>{t("invoices.number")}</Th>
                    <Th className="max-sm:hidden">{t("invoices.issueDate")}</Th>
                    <Th>{t("common.status")}</Th>
                    <Th numeric>{t("invoices.total")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <Tr key={invoice.id}>
                      <Td className="whitespace-nowrap font-medium">
                        <Link href={`/app/invoices/${invoice.id}`} className="text-primary-ink underline-offset-2 hover:underline">
                          {invoice.number}
                        </Link>
                        <span className="block text-xs font-normal text-muted sm:hidden">{format.date(invoice.issuedAt)}</span>
                      </Td>
                      <Td className="whitespace-nowrap text-muted max-sm:hidden">{format.date(invoice.issuedAt)}</Td>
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
          {currencies.length > 0 ? (
            <StatementForm
              action={`/api/clients/${client.id}/statement`}
              currencies={currencies.map(({ currency }) => currency)}
              currency={client.currency}
              from={`${today.slice(0, 4)}-01-01`}
              to={today}
              t={t}
            />
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
        <Card>
          <CardHeader title={t("clients.contact")} />
          <CardBody>
            <dl className="flex flex-col gap-3 text-sm">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="whitespace-pre-line break-words font-medium">{value || "–"}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
        {can("write") ? <PortalCard clientId={client.id} initialUrl={portalLink(client)} /> : null}
        </div>
      </div>
    </>
  );
}
