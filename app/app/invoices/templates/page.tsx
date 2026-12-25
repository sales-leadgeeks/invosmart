import type { Metadata } from "next";
import Link from "next/link";

import { NotaPad } from "@/components/art/objects";
import { ListCard } from "@/components/lists/ListCard";
import { ListToolbar } from "@/components/lists/ListToolbar";
import { NoResults } from "@/components/lists/NoResults";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { listTemplates, parseTemplateListQuery } from "@/lib/invoices/templates";
import type { SearchParams } from "@/lib/lists";
import { formatMoney } from "@/lib/money";

import { TemplateRowActions } from "./TemplateRowActions";

const BASE_PATH = "/app/invoices/templates";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("templates.title") };
}

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, scope, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parseTemplateListQuery(params);
  const { templates, pagination } = await listTemplates(db, scope, query);
  const empty = pagination.total === 0 && !query.q;
  const sortable = { query, basePath: BASE_PATH, params };
  const create = can("write") ? (
    <ButtonLink href="/app/invoices/templates/new">
      {t("templates.new")}
    </ButtonLink>
  ) : null;

  return (
    <>
      <PageHeader title={t("templates.title")} description={t("templates.description")} actions={empty ? null : create} />
      <ListCard>
        {empty ? (
          <EmptyState art={<NotaPad />} title={t("templates.empty")} description={t("templates.emptyDescription")} action={create} />
        ) : (
          <>
            <ListToolbar searchLabel={t("templates.search")} />
            {templates.length === 0 ? (
              <NoResults t={t} href={BASE_PATH} />
            ) : (
            <Table label={t("templates.title")}>
              <thead>
                <tr>
                  <SortableTh sort="name" className="max-sm:whitespace-normal" {...sortable}>
                    {t("templates.name")}
                  </SortableTh>
                  <SortableTh sort="client" className="max-sm:hidden" {...sortable}>
                    {t("documents.client")}
                  </SortableTh>
                  <SortableTh sort="total" numeric {...sortable}>
                    {t("invoices.total")}
                  </SortableTh>
                  <SortableTh sort="updated" className="max-md:hidden" {...sortable}>
                    {t("templates.updated")}
                  </SortableTh>
                  {can("write") ? (
                    <Th>
                      <span className="sr-only">{t("invoices.actions.more")}</span>
                    </Th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {templates.map((template) => (
                  <Tr key={template.id}>
                    <Td className="font-medium">
                      {can("write") ? (
                        <Link href={`${BASE_PATH}/${template.id}`} className="ink-link">
                          {template.name}
                        </Link>
                      ) : (
                        template.name
                      )}
                      <span className="block text-xs font-normal text-muted sm:hidden">{template.client}</span>
                    </Td>
                    <Td className="max-sm:hidden">{template.client}</Td>
                    <Td numeric className="whitespace-nowrap">{formatMoney(template.total, template.currency)}</Td>
                    <Td className="whitespace-nowrap max-md:hidden">{format.date(template.updatedAt)}</Td>
                    {can("write") ? (
                      <Td>
                        <TemplateRowActions template={{ id: template.id, name: template.name }} />
                      </Td>
                    ) : null}
                  </Tr>
                ))}
              </tbody>
            </Table>
            )}
            <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
          </>
        )}
      </ListCard>
    </>
  );
}
