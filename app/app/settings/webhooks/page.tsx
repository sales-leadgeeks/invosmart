import type { Metadata } from "next";

import { Notice, PageHeader } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { isWebhookStorageConfigured, listEndpoints } from "@/lib/webhooks/service";

import { WebhookManager } from "./WebhookManager";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("webhooks.title") };
}

export default async function WebhooksPage() {
  const { t, organizationId, can } = await loadAppPage();
  const allowed = can("manage_workspace");
  return (
    <>
      <PageHeader title={t("webhooks.title")} description={t("webhooks.description")} />
      {!allowed ? (
        <Notice tone="warning">{t("workspaceSettings.noAccess")}</Notice>
      ) : !isWebhookStorageConfigured() ? (
        <Notice tone="warning">{t("errors.ENCRYPTION_NOT_CONFIGURED")}</Notice>
      ) : (
        <WebhookManager workspaceId={organizationId} endpoints={await listEndpoints(db, organizationId)} />
      )}
    </>
  );
}
