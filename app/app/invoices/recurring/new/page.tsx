import type { Metadata } from "next";

import { Notice, PageHeader } from "@/components/ui/Section";
import { daysBetween, toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";
import { getI18n } from "@/lib/i18n/server";
import { readDocumentContent } from "@/lib/invoices/documents";
import { loadAppPage } from "@/lib/invoices/page-data";

import { RecurringEditor } from "../RecurringEditor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("recurring.new") };
}

/** Starts empty, or from an invoice (`?invoice=<id>`). */
export default async function NewRecurringPage({ searchParams }: { searchParams: Promise<{ invoice?: string }> }) {
  const { t, settings, scope, can } = await loadAppPage();
  const { invoice: invoiceId } = await searchParams;
  const invoice = invoiceId ? await db.invoice.findFirst({ where: { id: invoiceId, ...scope } }) : null;
  const onDate = (instant: Date) => toCalendarDate(instant, settings.timeZone);

  return (
    <>
      <PageHeader title={t("recurring.new")} description={t("recurring.newDescription")} />
      {can("write") ? (
        <RecurringEditor
          workspaceTaxes={settings.taxRates}
          emailConfigured={isEmailConfigured()}
          initial={
            invoice
              ? { ...readDocumentContent(invoice), client: invoice.client, clientId: invoice.clientId, notes: invoice.notes }
              : {
                  currency: settings.defaultCurrency,
                  taxes: settings.taxRates.filter((rate) => rate.isDefault),
                  taxInclusive: settings.taxInclusive,
                }
          }
          settings={{
            frequency: "monthly",
            startOn: onDate(new Date()),
            endOn: "",
            dueInDays: invoice?.dueAt ? String(Math.max(0, daysBetween(onDate(invoice.issuedAt), onDate(invoice.dueAt)))) : "14",
            autoSend: false,
          }}
        />
      ) : (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      )}
    </>
  );
}
