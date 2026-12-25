import type { Metadata } from "next";

import { Notice, PageHeader } from "@/components/ui/Section";
import { addDays, toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { QuoteEditor } from "../QuoteEditor";

const VALID_DAYS = 14;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("quotes.new") };
}

/** Starts empty, or for a client (`?client=<id>`). */
export default async function NewQuotePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { t, settings, scope, can } = await loadAppPage();
  const { client: clientId } = await searchParams;
  const client = clientId ? await db.client.findFirst({ where: { id: clientId, ...scope } }) : null;
  const today = toCalendarDate(new Date(), settings.timeZone);
  return (
    <>
      <PageHeader title={t("quotes.new")} />
      {can("write") ? (
        <QuoteEditor
          workspaceTaxes={settings.taxRates}
          issuedOn={today}
          validUntil={addDays(today, VALID_DAYS)}
          initial={{
            currency: client?.currency ?? settings.defaultCurrency,
            taxes: settings.taxRates.filter((rate) => rate.isDefault),
            taxInclusive: settings.taxInclusive,
            ...(client ? { client: client.name, clientId: client.id } : {}),
          }}
        />
      ) : (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      )}
    </>
  );
}
