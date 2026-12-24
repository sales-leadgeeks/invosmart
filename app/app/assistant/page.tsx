import type { Metadata } from "next";

import { Notice, PageHeader } from "@/components/ui/Card";
import { isAssistantOn, loadConversation } from "@/lib/assistant/chat";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { AssistantChat } from "./AssistantChat";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("assistant.title") };
}

export default async function AssistantPage() {
  const { t, organizationId, userId, can } = await loadAppPage();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHeader title={t("assistant.title")} description={t("assistant.description")} />
      {isAssistantOn() ? (
        <AssistantChat initial={await loadConversation(db, { organizationId, userId })} canWrite={can("write")} />
      ) : (
        <Notice tone="warning">{t("assistant.notConfigured")}</Notice>
      )}
    </div>
  );
}
