import type { Metadata } from "next";
import Link from "next/link";

import { Quote } from "@/components/art/vignettes";
import { MovingRows } from "@/components/motion/MovingRows";
import { Travel } from "@/components/motion/Travel";
import { ListCard } from "@/components/lists/ListCard";
import { ListToolbar } from "@/components/lists/ListToolbar";
import { NoResults } from "@/components/lists/NoResults";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { StatusTabs } from "@/components/lists/StatusTabs";
import { QuoteStateBadge } from "@/components/quotes/QuoteStateBadge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { listHref, type SearchParams } from "@/lib/lists";
import { formatMoney } from "@/lib/money";
import { listQuotes, parseQuoteListQuery, QUOTE_STATES } from "@/lib/quotes/service";

const BASE_PATH = "/app/quotes";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("quotes.title") };
}

export default async function QuotesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, organizationId, settings, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parseQuoteListQuery(params);
  const { quotes, counts, pagination } = await listQuotes(db, organizationId, query, settings.timeZone);
  const empty = counts.ALL === 0 && !query.q && !query.state;
  const create = can("write") ? (
    <ButtonLink href={`${BASE_PATH}/new`}>
      {t("quotes.new")}
    </ButtonLink>
  ) : null;
  const sortable = { query, basePath: BASE_PATH, params };

  return (
    <>
      <PageHeader title={t("quotes.title")} description={t("quotes.description")} actions={empty ? null : create} />
      <ListCard>
        {empty ? (
          <EmptyState art={<Quote />} title={t("quotes.empty")} description={t("quotes.emptyDescription")} action={create} />
        ) : (
          <>
            <StatusTabs
              label={t("common.status")}
              tabs={(["ALL", ...QUOTE_STATES] as const).map((state) => ({
                key: state,
                label: state === "ALL" ? t("common.all") : t(`quotes.states.${state}`),
                count: counts[state],
                href: listHref(BASE_PATH, params, { status: state === "ALL" ? null : state.toLowerCase(), page: null }),
                current: (query.state ?? "ALL") === state,
              }))}
            />
            <ListToolbar searchLabel={t("quotes.search")} />
            {quotes.length === 0 ? (
              <NoResults t={t} href={BASE_PATH} />
            ) : (
              <Table label={t("quotes.title")}>
                <thead>
                  <tr>
                    <SortableTh sort="number" {...sortable}>
                      {t("quotes.number")}
                    </SortableTh>
                    <SortableTh sort="client" {...sortable} className="max-sm:hidden">
                      {t("documents.client")}
                    </SortableTh>
                    <Th>{t("common.status")}</Th>
                    <SortableTh sort="expires" {...sortable} className="max-md:hidden">
                      {t("quotes.validUntil")}
                    </SortableTh>
                    <SortableTh sort="total" numeric {...sortable}>
                      {t("invoices.total")}
                    </SortableTh>
                  </tr>
                </thead>
                <MovingRows>
                  {quotes.map((quote) => (
                    <Tr key={quote.id} data-row={quote.id}>
                      <Td className="whitespace-nowrap font-medium">
                        <Link href={`${BASE_PATH}/${quote.id}`}>
                          <Travel oneWay name={`document:${quote.id}`} className="ink-link inline-block">
                            {quote.number}
                          </Travel>
                        </Link>
                        <span className="block max-w-32 truncate text-xs font-normal text-muted sm:hidden">{quote.client}</span>
                      </Td>
                      <Td className="min-w-36 max-sm:hidden">{quote.client}</Td>
                      <Td>
                        <QuoteStateBadge state={quote.state} />
                      </Td>
                      <Td className="whitespace-nowrap max-md:hidden">
                        {quote.validUntil ? format.date(toInstant(quote.validUntil, format.timeZone)) : "–"}
                      </Td>
                      <Td numeric className="whitespace-nowrap font-medium">
                        {formatMoney(quote.total, quote.currency)}
                      </Td>
                    </Tr>
                  ))}
                </MovingRows>
              </Table>
            )}
            <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
          </>
        )}
      </ListCard>
    </>
  );
}
