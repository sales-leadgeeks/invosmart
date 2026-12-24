import { Download } from "lucide-react";
import type { Metadata } from "next";

import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Notice, PageHeader } from "@/components/ui/Card";
import { apiKeyFields } from "@/lib/api-keys";
import { appUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { openApiDocument } from "@/lib/openapi";

import { ApiKeyManager } from "./ApiKeyManager";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("api.title") };
}

const operations = Object.entries(openApiDocument.paths).map(([path, item]) => ({
  path,
  methods: Object.keys(item)
    .filter((method) => method !== "parameters")
    .map((method) => method.toUpperCase()),
}));

export default async function ApiSettingsPage() {
  const { t, organizationId, can } = await loadAppPage();
  const example = `curl ${appUrl("/api/v1/invoices")} \\\n  -H "Authorization: Bearer inv_live_..."`;
  return (
    <>
      <PageHeader
        title={t("api.title")}
        description={t("api.description")}
        actions={
          <ButtonLink href="/api/openapi.json" target="_blank" rel="noreferrer" prefetch={false} variant="secondary" icon={<Download className="size-4" aria-hidden />}>
            {t("api.openApi")}
          </ButtonLink>
        }
      />
      <div className="flex flex-col gap-4">
        {can("manage_workspace") ? (
          <ApiKeyManager
            workspaceId={organizationId}
            keys={await db.apiKey.findMany({ where: { organizationId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100, select: apiKeyFields })}
          />
        ) : (
          <Notice tone="warning">{t("api.noAccess")}</Notice>
        )}
        <Card>
          <CardHeader title={t("api.usage")} />
          <CardBody className="flex flex-col gap-4 text-sm">
            <p>{t("api.usageAuth")}</p>
            <pre tabIndex={0} aria-label={t("api.example")} className="overflow-x-auto rounded-lg border border-line bg-bg p-3">
              <code>{example}</code>
            </pre>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-muted">
              <li>{t("api.usageIdempotency")}</li>
              <li>{t("api.usagePagination")}</li>
              <li>{t("api.usageAmounts")}</li>
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("api.operations")} description={t("api.operationsDescription")} />
          <CardBody>
            <ul className="grid gap-x-8 gap-y-2.5 text-sm md:grid-cols-2">
              {operations.map(({ path, methods }) => (
                <li key={path} className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <code>{path}</code>
                  <span className="text-xs text-muted">{methods.join(" · ")}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
