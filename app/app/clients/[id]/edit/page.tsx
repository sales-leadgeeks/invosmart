import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ClientForm } from "@/components/clients/ClientForm";
import { PageHeader } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("clients.edit") };
}

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, scope, can } = await loadAppPage();
  const { id } = await params;
  const client = await db.client.findFirst({
    where: { id, ...scope },
    select: { id: true, name: true, company: true, email: true, phone: true, taxId: true, address: true, notes: true, currency: true, documentLocale: true },
  });
  if (!client) notFound();
  if (!can("write")) redirect(`/app/clients/${id}`);
  return (
    <>
      <PageHeader title={t("clients.edit")} description={client.name} />
      <ClientForm initial={client} />
    </>
  );
}
