import type { Metadata } from "next";
import Link from "next/link";

import { MovingRows } from "@/components/motion/MovingRows";
import { ListToolbar } from "@/components/lists/ListToolbar";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { ButtonLink } from "@/components/ui/Button";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { EmptyState, PageHeader, Section } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { listClients, parseClientListQuery } from "@/lib/clients/service";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import type { SearchParams } from "@/lib/lists";

const BASE_PATH = "/app/clients";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.clients") };
}

export default async function ClientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, scope, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parseClientListQuery(params);
  const { clients, pagination } = await listClients(db, scope, query);
  const empty = pagination.total === 0 && !query.q;
  const create = can("write") ? (
    <>
      <ButtonLink href="/app/clients/import" variant="secondary">
        {t("imports.action")}
      </ButtonLink>
      <ButtonLink href="/app/clients/new">
        {t("clients.new")}
      </ButtonLink>
    </>
  ) : null;
  const sortable = { query, basePath: BASE_PATH, params };

  return (
    <>
      <PageHeader title={t("nav.clients")} description={t("clients.description")} actions={empty ? null : create} />
      <Section>
        {empty ? (
          <EmptyState title={t("clients.empty")} description={t("clients.emptyDescription")} action={create} />
        ) : (
          <>
            <ListToolbar searchLabel={t("clients.search")} />
            {clients.length === 0 ? (
              <EmptyState title={t("lists.noResults")} description={t("lists.noResultsDescription")} />
            ) : (
              <Table label={t("nav.clients")}>
                <thead>
                  <tr>
                    <SortableTh sort="name" {...sortable}>
                      {t("common.name")}
                    </SortableTh>
                    <SortableTh sort="company" className="max-md:hidden" {...sortable}>
                      {t("clients.form.company")}
                    </SortableTh>
                    <Th className="max-sm:hidden">{t("common.email")}</Th>
                    <Th numeric>{t("invoices.title")}</Th>
                    <Th numeric>{t("clients.received")}</Th>
                  </tr>
                </thead>
                <MovingRows>
                  {clients.map((client) => (
                    <Tr key={client.id} data-row={client.id}>
                      <Td className="min-w-40 font-medium">
                        <Link href={`/app/clients/${client.id}`} className="ink-link">
                          {client.name}
                        </Link>
                      </Td>
                      <Td className="max-md:hidden">{client.company ?? "–"}</Td>
                      <Td className="max-sm:hidden">{client.email ?? "–"}</Td>
                      <Td numeric>{format.number(client.invoiceCount)}</Td>
                      <Td numeric className="whitespace-nowrap">
                        <MoneyTotals totals={client.revenue} emptyCurrency={client.currency} />
                      </Td>
                    </Tr>
                  ))}
                </MovingRows>
              </Table>
            )}
            <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
          </>
        )}
      </Section>
    </>
  );
}
