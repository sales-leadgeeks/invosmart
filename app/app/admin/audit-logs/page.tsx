import type { Metadata } from "next";

import { ListToolbar } from "@/components/lists/ListToolbar";
import { NoResults } from "@/components/lists/NoResults";
import { Pagination } from "@/components/lists/Pagination";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageHeader, Section } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { listAuditLogs } from "@/lib/audit/list";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { getI18n } from "@/lib/i18n/server";
import type { SearchParams } from "@/lib/lists";

const BASE_PATH = "/app/admin/audit-logs";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.audit.title") };
}

export default async function AuditLogsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format }, params] = await Promise.all([loadOperatorPage(), searchParams]);
  const { logs, entities, pagination } = await listAuditLogs(params);
  return (
    <>
      <PageHeader title={t("operator.audit.title")} description={t("operator.audit.description")} />
      <Section>
        <ListToolbar
          searchLabel={t("operator.audit.search")}
          filters={[
            { kind: "select", name: "record", label: t("operator.audit.record"), options: entities.map((entity) => ({ value: entity, label: entity })) },
            { kind: "date", name: "from", label: t("operator.audit.from") },
            { kind: "date", name: "to", label: t("operator.audit.to") },
          ]}
        />
        {logs.length === 0 ? (
          entities.length === 0 ? (
            <EmptyState title={t("operator.audit.empty")} description={t("operator.audit.emptyHint")} action={<ButtonLink href="/app/admin" variant="secondary">{t("operator.nav.overview")}</ButtonLink>} />
          ) : (
            <NoResults t={t} href={BASE_PATH} />
          )
        ) : (
          <Table label={t("operator.audit.title")}>
            <thead>
              <tr>
                <Th>{t("operator.audit.time")}</Th>
                <Th>{t("operator.audit.action")}</Th>
                <Th>{t("operator.audit.person")}</Th>
                <Th>{t("operator.audit.workspace")}</Th>
                <Th>{t("operator.audit.address")}</Th>
                <Th>{t("operator.audit.details")}</Th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <Tr key={log.id}>
                  <Td className="whitespace-nowrap align-top">{format.dateTime(log.createdAt)}</Td>
                  <Td className="align-top">
                    <span className="font-mono text-xs">{log.action}</span>
                    <span className="block type-label">
                      {log.entity} {log.entityId ? <span className="font-mono">{log.entityId}</span> : null}
                    </span>
                  </Td>
                  <Td className="align-top">
                    {log.user ? (
                      <>
                        {log.user.name}
                        <span className="block type-label">{log.user.email}</span>
                      </>
                    ) : (
                      <span className="text-muted">{log.userId ?? t("operator.system")}</span>
                    )}
                  </Td>
                  <Td className="align-top font-mono text-xs">{log.tenantId ?? "–"}</Td>
                  <Td className="align-top font-mono text-xs">{log.ipAddress ?? "–"}</Td>
                  <Td className="align-top">
                    {log.details ? (
                      <details>
                        <summary className="cursor-pointer text-primary-ink">{t("operator.audit.showDetails")}</summary>
                        <pre className="mt-2 max-h-60 max-w-96 overflow-auto border border-line bg-overlay/6 p-2 font-mono text-xs">{JSON.stringify(log.details, null, 2)}</pre>
                      </details>
                    ) : (
                      "–"
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
      </Section>
    </>
  );
}
