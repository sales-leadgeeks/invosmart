import { LayoutTemplate, Plus } from "lucide-react";
import type { Metadata } from "next";

import { ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { formatMoney } from "@/lib/money";

import { TemplateRowActions } from "./TemplateRowActions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("templates.title") };
}

export default async function TemplatesPage() {
  const { t, format, scope, can } = await loadAppPage();
  const templates = await db.invoiceTemplate.findMany({
    where: scope,
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, client: true, total: true, currency: true, updatedAt: true },
  });
  const create = can("write") ? (
    <ButtonLink href="/app/invoices/templates/new" icon={<Plus className="size-4" aria-hidden />}>
      {t("templates.new")}
    </ButtonLink>
  ) : null;

  return (
    <>
      <PageHeader title={t("templates.title")} description={t("templates.description")} actions={templates.length > 0 ? create : null} />
      <Card>
        {templates.length === 0 ? (
          <EmptyState icon={<LayoutTemplate aria-hidden />} title={t("templates.empty")} description={t("templates.emptyDescription")} action={create} />
        ) : (
          <Table label={t("templates.title")}>
            <thead>
              <tr>
                <Th>{t("templates.name")}</Th>
                <Th>{t("documents.client")}</Th>
                <Th numeric>{t("invoices.total")}</Th>
                <Th>{t("templates.updated")}</Th>
                {can("write") ? (
                  <Th>
                    <span className="sr-only">{t("invoices.actions.more")}</span>
                  </Th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {templates.map((template) => (
                <Tr key={template.id}>
                  <Td className="font-medium">{template.name}</Td>
                  <Td>{template.client}</Td>
                  <Td numeric>{formatMoney(template.total, template.currency)}</Td>
                  <Td className="whitespace-nowrap text-muted">{format.date(template.updatedAt)}</Td>
                  {can("write") ? (
                    <Td>
                      <TemplateRowActions template={{ id: template.id, name: template.name }} />
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
