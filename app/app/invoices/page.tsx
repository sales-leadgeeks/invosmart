import { Download, FileText, Plus, Upload } from "lucide-react";
import type { Metadata } from "next";

import { ListToolbar } from "@/components/lists/ListToolbar";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { StatusTabs } from "@/components/lists/StatusTabs";
import { ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { db } from "@/lib/db";
import type { MessageKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { markUserOverdueInvoices } from "@/lib/invoices";
import { getInvoiceCurrencies } from "@/lib/invoices/currencies";
import { balanceDue } from "@/lib/invoices/ledger";
import { listInvoices, parseInvoiceListQuery } from "@/lib/invoices/list";
import { loadAppPage } from "@/lib/invoices/page-data";
import { listHref, type SearchParams } from "@/lib/lists";
import { invoiceStatusValues } from "@/lib/schemas";

import { InvoiceTable } from "./InvoiceTable";

const BASE_PATH = "/app/invoices";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("invoices.title") };
}

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, scope, settings, userId, organizationId, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parseInvoiceListQuery(params);
  await markUserOverdueInvoices(db, userId, new Date(), organizationId);
  const [{ invoices, counts, pagination }, currencies, client] = await Promise.all([
    listInvoices(db, scope, query, settings.timeZone),
    getInvoiceCurrencies(db, scope),
    query.clientId ? db.client.findFirst({ where: { id: query.clientId, ...scope }, select: { name: true } }) : null,
  ]);
  const filtered = Boolean(query.q || query.status || query.clientId || query.currency || query.from || query.to);
  const empty = !filtered && counts.ALL === 0;
  const importLink = can("write") ? (
    <ButtonLink href="/app/invoices/import" variant="secondary" icon={<Upload className="size-4" aria-hidden />}>
      {t("imports.action")}
    </ButtonLink>
  ) : null;
  const create = can("write") ? (
    <>
      {importLink}
      <ButtonLink href="/app/invoices/new" icon={<Plus className="size-4" aria-hidden />}>
        {t("nav.newInvoice")}
      </ButtonLink>
    </>
  ) : null;
  const header = (sort: string, key: MessageKey, { numeric = false, className = "" } = {}) => (
    <SortableTh sort={sort} query={query} basePath={BASE_PATH} params={params} numeric={numeric} className={className}>
      {t(key)}
    </SortableTh>
  );

  return (
    <>
      <PageHeader
        title={t("invoices.title")}
        description={client ? t("invoices.ofClient", { name: client.name }) : undefined}
        actions={
          empty ? null : (
            <>
              {importLink}
              <ButtonLink
                variant="secondary"
                prefetch={false}
                href={listHref("/api/invoices/export", params, { page: null, pageSize: null, format: "xlsx" })}
                icon={<Download className="size-4" aria-hidden />}
              >
                {t("lists.export")}
              </ButtonLink>
            </>
          )
        }
      />
      <Card>
        {empty ? (
          <EmptyState icon={<FileText aria-hidden />} title={t("invoices.empty")} description={t("invoices.emptyDescription")} action={create} />
        ) : (
          <>
            <StatusTabs
              label={t("common.status")}
              tabs={(["ALL", ...invoiceStatusValues] as const)
                // These two are rare; they appear once there is something in them.
                .filter((status) => !["UNPAID", "VOID"].includes(status) || counts[status] > 0 || query.status === status)
                .map((status) => ({
                  key: status,
                  label: status === "ALL" ? t("common.all") : t(`invoices.status.${status.toLowerCase()}` as MessageKey),
                  count: counts[status],
                  href: listHref(BASE_PATH, params, { status: status === "ALL" ? null : status, page: null }),
                  current: (query.status ?? "ALL") === status,
                }))}
            />
            <ListToolbar
              searchLabel={t("invoices.search")}
              filters={[
                ...(currencies.length > 1
                  ? [{ kind: "select" as const, name: "currency", label: t("documents.currency"), options: currencies.map((code) => ({ value: code, label: code })) }]
                  : []),
                { kind: "date", name: "from", label: t("lists.issuedFrom") },
                { kind: "date", name: "to", label: t("lists.issuedTo") },
              ]}
            />
            {invoices.length === 0 ? (
              <EmptyState title={t("lists.noResults")} description={t("lists.noResultsDescription")} />
            ) : (
              <InvoiceTable
                canWrite={can("write")}
                header={
                  <>
                    {header("number", "invoices.number")}
                    {header("client", "documents.client", { className: "max-sm:hidden" })}
                    {header("issued", "invoices.issueDate", { className: "max-md:hidden" })}
                    {header("due", "invoices.dueDate", { className: "max-md:hidden" })}
                    {header("status", "common.status")}
                    {header("total", "invoices.total", { numeric: true })}
                  </>
                }
                rows={invoices.map((invoice) => ({
                  id: invoice.id,
                  number: invoice.number,
                  client: invoice.client,
                  issuedAt: invoice.issuedAt.toISOString(),
                  dueAt: invoice.dueAt?.toISOString() ?? null,
                  status: invoice.status,
                  total: invoice.total,
                  paid: invoice.paid + invoice.credited,
                  balance: balanceDue(invoice),
                  currency: invoice.currency,
                }))}
              />
            )}
            <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
          </>
        )}
      </Card>
    </>
  );
}
