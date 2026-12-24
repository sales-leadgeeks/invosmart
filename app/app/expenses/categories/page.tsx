import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

import { ButtonLink } from "@/components/ui/Button";
import { Notice, PageHeader } from "@/components/ui/Card";
import { db } from "@/lib/db";
import { categoryName, listCategories } from "@/lib/expenses/categories";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

import { CategoryManager } from "./CategoryManager";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("expenses.categoryPage.title") };
}

export default async function ExpenseCategoriesPage() {
  const { t, organizationId, can } = await loadAppPage();
  return (
    <>
      <PageHeader
        title={t("expenses.categoryPage.title")}
        description={t("expenses.categoryPage.description")}
        actions={
          <ButtonLink href="/app/expenses" variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
            {t("expenses.categoryPage.back")}
          </ButtonLink>
        }
      />
      {can("write") ? (
        <CategoryManager
          categories={(await listCategories(db, organizationId)).map((category) => ({
            id: category.id,
            name: categoryName(category, t),
            isDefault: category.key !== null,
            archived: category.archivedAt !== null,
            expenses: category._count.expenses,
          }))}
        />
      ) : (
        <Notice tone="warning">{t("errors.WORKSPACE_ACCESS_DENIED")}</Notice>
      )}
    </>
  );
}
