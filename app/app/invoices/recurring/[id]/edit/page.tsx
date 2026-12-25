import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";
import { getI18n } from "@/lib/i18n/server";
import { readDocumentContent } from "@/lib/invoices/documents";
import { loadAppPage } from "@/lib/invoices/page-data";
import { frequencyOf } from "@/lib/recurring/schedule";

import { RecurringEditor } from "../../RecurringEditor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("recurring.edit") };
}

export default async function EditRecurringPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, settings, organizationId, can } = await loadAppPage();
  const { id } = await params;
  const schedule = await db.recurringInvoice.findFirst({ where: { id, organizationId } });
  if (!schedule) notFound();
  if (!can("write")) redirect(`/app/invoices/recurring/${id}`);
  return (
    <>
      <PageHeader title={t("recurring.edit")} description={t("recurring.editDescription")} />
      <RecurringEditor
        id={id}
        position={schedule.position}
        workspaceTaxes={settings.taxRates}
        emailConfigured={isEmailConfigured()}
        initial={{ ...readDocumentContent(schedule), client: schedule.client, clientId: schedule.clientId, notes: schedule.notes }}
        settings={{
          frequency: frequencyOf(schedule),
          startOn: schedule.startOn,
          endOn: schedule.endOn ?? "",
          dueInDays: schedule.dueInDays === null ? "" : String(schedule.dueInDays),
          autoSend: schedule.autoSend,
        }}
      />
    </>
  );
}
