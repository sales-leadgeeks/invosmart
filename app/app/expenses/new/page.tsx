import type { Metadata } from "next";

import { ExpenseForm } from "@/components/expenses/ExpenseForm";
import { Notice, PageHeader } from "@/components/ui/Section";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { categoryOptions, listCategories } from "@/lib/expenses/categories";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("expenses.new") };
}

export default async function NewExpensePage() {
  const { t, settings, organizationId, can } = await loadAppPage();
  if (!can("write")) return <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>;
  return (
    <>
      <PageHeader title={t("expenses.new")} />
      <ExpenseForm
        categories={categoryOptions(await listCategories(db, organizationId), t)}
        initial={{
          spentOn: toCalendarDate(new Date(), settings.timeZone),
          vendor: "",
          categoryId: "",
          client: null,
          currency: settings.defaultCurrency,
          amount: null,
          tax: 0,
          note: null,
          source: "manual",
        }}
      />
    </>
  );
}
