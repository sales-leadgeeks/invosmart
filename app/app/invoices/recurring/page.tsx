import type { Metadata } from "next";
import Link from "next/link";

import { Recurring } from "@/components/art/vignettes";
import { MovingRows } from "@/components/motion/MovingRows";
import { ListCard } from "@/components/lists/ListCard";
import { ListToolbar } from "@/components/lists/ListToolbar";
import { NoResults } from "@/components/lists/NoResults";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import type { SearchParams } from "@/lib/lists";
import { formatMoney } from "@/lib/money";
import { frequencyOf } from "@/lib/recurring/schedule";
import { listRecurring, parseRecurringListQuery } from "@/lib/recurring/service";

import { RecurringStatusBadge } from "./RecurringStatusBadge";

const BASE_PATH = "/app/invoices/recurring";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("recurring.title") };
}

export default async function RecurringPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, organizationId, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parseRecurringListQuery(params);
  const { schedules, pagination } = await listRecurring(db, organizationId, query);
  const empty = pagination.total === 0 && !query.q;
  const create = can("write") ? (
    <ButtonLink href={`${BASE_PATH}/new`}>
      {t("recurring.new")}
    </ButtonLink>
  ) : null;
  const sortable = { query, basePath: BASE_PATH, params };

  return (
    <>
      <PageHeader title={t("recurring.title")} description={t("recurring.description")} actions={empty ? null : create} />
      <ListCard>
        {empty ? (
          <EmptyState art={<Recurring />} title={t("recurring.empty")} description={t("recurring.emptyDescription")} action={create} />
        ) : (
          <>
            <ListToolbar searchLabel={t("recurring.search")} />
            {schedules.length === 0 ? (
              <NoResults t={t} href={BASE_PATH} />
            ) : (
              <Table label={t("recurring.title")}>
                <thead>
                  <tr>
                    <SortableTh sort="client" {...sortable}>
                      {t("documents.client")}
                    </SortableTh>
                    <Th className="max-sm:hidden">{t("recurring.frequency")}</Th>
                    <SortableTh sort="next" {...sortable}>
                      {t("recurring.nextOn")}
                    </SortableTh>
                    <Th className="max-md:hidden">{t("common.status")}</Th>
                    <SortableTh sort="total" numeric {...sortable}>
                      {t("invoices.total")}
                    </SortableTh>
                  </tr>
                </thead>
                <MovingRows>
                  {schedules.map((schedule) => (
                    <Tr key={schedule.id} data-row={schedule.id}>
                      <Td className="font-medium sm:min-w-36">
                        <Link href={`${BASE_PATH}/${schedule.id}`} className="ink-link">
                          {schedule.client}
                        </Link>
                      </Td>
                      <Td className="max-sm:hidden">{t(`recurring.frequencies.${frequencyOf(schedule)}`)}</Td>
                      <Td className="whitespace-nowrap">
                        {schedule.status === "ACTIVE" && schedule.nextOn ? (
                          format.date(toInstant(schedule.nextOn, format.timeZone))
                        ) : (
                          <RecurringStatusBadge status={schedule.status} />
                        )}
                      </Td>
                      <Td className="max-md:hidden">
                        <RecurringStatusBadge status={schedule.status} failed={schedule.lastError !== null} />
                      </Td>
                      <Td numeric className="whitespace-nowrap font-medium">
                        {formatMoney(schedule.total, schedule.currency)}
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
