import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { readDocumentContent } from "@/lib/invoices/documents";
import { loadAppPage } from "@/lib/invoices/page-data";

import { TemplateEditor } from "../TemplateEditor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("templates.edit") };
}

export default async function EditTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { settings, scope, can } = await loadAppPage();
  const { id } = await params;
  const template = await db.invoiceTemplate.findFirst({ where: { id, ...scope } });
  if (!template) notFound();
  if (!can("write")) redirect("/app/invoices/templates");
  return (
    <>
      <PageHeader title={template.name} />
      <TemplateEditor
        id={template.id}
        name={template.name}
        workspaceTaxes={settings.taxRates}
        initial={{ ...readDocumentContent(template), client: template.client, clientId: template.clientId, notes: template.notes }}
      />
    </>
  );
}
