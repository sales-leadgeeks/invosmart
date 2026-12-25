import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ExpenseForm } from "@/components/expenses/ExpenseForm";
import { PageHeader } from "@/components/ui/Section";
import { fromDateColumn } from "@/lib/dates";
import { db } from "@/lib/db";
import { categoryOptions, listCategories } from "@/lib/expenses/categories";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { formatMoney } from "@/lib/money";

import { DeleteExpenseButton } from "./DeleteExpenseButton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("expenses.edit") };
}

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { t, format, organizationId, can } = await loadAppPage();
  const { id } = await params;
  if (!can("write")) redirect("/app/expenses");
  const expense = await db.expense.findFirst({ where: { id, organizationId }, include: { client: { select: { id: true, name: true } } } });
  if (!expense) notFound();
  const [categories, creator] = await Promise.all([
    listCategories(db, organizationId),
    expense.createdById ? db.user.findUnique({ where: { id: expense.createdById }, select: { name: true, email: true } }) : null,
  ]);
  const addedOn = format.date(expense.createdAt);

  return (
    <>
      <PageHeader
        title={t("expenses.edit")}
        description={creator ? t("expenses.addedBy", { name: creator.name || creator.email, date: addedOn }) : t("expenses.addedOn", { date: addedOn })}
        actions={<DeleteExpenseButton id={id} vendor={expense.vendor} amount={formatMoney(expense.amount, expense.currency)} />}
      />
      <ExpenseForm
        categories={categoryOptions(categories, t, expense.categoryId)}
        initial={{
          id,
          spentOn: fromDateColumn(expense.spentOn),
          vendor: expense.vendor,
          categoryId: expense.categoryId,
          client: expense.client,
          currency: expense.currency,
          amount: expense.amount,
          tax: expense.tax,
          note: expense.note,
          source: expense.source === "scan" ? "scan" : "manual",
        }}
      />
    </>
  );
}
