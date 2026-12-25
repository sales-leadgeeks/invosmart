import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StatementForm } from "@/components/clients/StatementForm";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { AmountCard, GlassFacts, largeTotal } from "@/components/ui/AmountCard";
import { ButtonLink } from "@/components/ui/Button";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { EmptyState, Notice, PageHeader, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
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
    <ButtonLink href={`/app/invoices/new?client=${client.id}`}>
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
              <ButtonLink href={`/app/clients/${client.id}/edit`} variant="secondary">
                {t("common.edit")}
              </ButtonLink>
              {invoiceCount === 0 ? <DeleteClientButton id={client.id} name={client.name} /> : null}
            </>
          ) : null
        }
      />
      {client.emailProblem ? (
        <Notice tone="warning" className="mb-8" title={t(client.emailProblem === "complained" ? "clients.emailComplained" : "clients.emailBounced")}>
          {t(client.emailProblem === "complained" ? "clients.emailComplainedHint" : "clients.emailProblemHint")}
        </Notice>
      ) : null}
      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-7">
          <AmountCard label={t("dashboard.outstanding")} {...largeTotal(outstanding, client.currency)}>
            <GlassFacts items={[{ label: t("clients.received"), value: <MoneyTotals totals={received} emptyCurrency={client.currency} /> }]} />
          </AmountCard>
          <Section>
            <SectionHeader
              title={t("dashboard.recentInvoices")}
              actions={
                invoiceCount > 0 ? (
                  <ButtonLink href={`/app/invoices?client=${client.id}`} variant="secondary" size="sm">
                    {t("clients.allInvoices", { count: format.number(invoiceCount) })}
                  </ButtonLink>
                ) : null
              }
            />
            {invoices.length === 0 ? (
              <EmptyState title={t("clients.noInvoices")} description={t("invoices.emptyDescription")} action={create} />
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
                        <Link href={`/app/invoices/${invoice.id}`} className="ink-link">
                          {invoice.number}
                        </Link>
                        <span className="block text-xs font-normal text-muted sm:hidden">{format.date(invoice.issuedAt)}</span>
                      </Td>
                      <Td className="whitespace-nowrap max-sm:hidden">{format.date(invoice.issuedAt)}</Td>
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
        <div className="flex min-w-0 flex-col gap-7">
          <Section>
            <SectionHeader title={t("clients.contact")} />
            <SectionBody>
              <dl className="flex flex-col gap-3 text-sm">
                {facts.map(([label, value]) => (
                  <div key={label}>
                    <dt className="type-label">{label}</dt>
                    <dd className="whitespace-pre-line break-words font-medium">{value || "–"}</dd>
                  </div>
                ))}
              </dl>
            </SectionBody>
          </Section>
          {can("write") ? <PortalCard clientId={client.id} initialUrl={portalLink(client)} /> : null}
        </div>
      </div>
    </>
  );
}
