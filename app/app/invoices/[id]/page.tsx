import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { DocumentLines } from "@/components/documents/DocumentLines";
import { TotalsList } from "@/components/documents/TotalsList";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Card, CardBody, CardHeader, Notice, PageHeader } from "@/components/ui/Card";
import { getClientIp } from "@/lib/audit/auditLogger";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { readLineItems } from "@/lib/invoices/documents";
import { getInvoiceForCurrentUser } from "@/lib/invoices/get-invoice";
import { loadAppPage } from "@/lib/invoices/page-data";
import { availableCheckoutProviders } from "@/lib/payments/checkout";
import { readTaxLines } from "@/lib/tax";

import { InvoiceActions } from "./InvoiceActions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("invoices.title") };
}

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ payment?: string }>;
};

export default async function InvoiceDetailPage({ params, searchParams }: PageProps) {
  const { t, format, can, scope } = await loadAppPage();
  const { id } = await params;
  // The same function the API route uses, so authorization and the lazy
  // OVERDUE transition cannot drift between the two.
  const result = await getInvoiceForCurrentUser({
    id,
    ipAddress: getClientIp({ headers: await headers() } as unknown as Request),
  });
  if (!result.ok) {
    if (result.reason === "unauthorized") redirect("/auth/login");
    if (result.reason === "not_found" || result.reason === "invalid_id") notFound();
    throw new Error("Failed to load invoice detail");
  }

  const { invoice } = result;
  const client = invoice.clientId
    ? await db.client.findFirst({ where: { id: invoice.clientId, ...scope }, select: { id: true, email: true, address: true } })
    : null;
  const { payment } = await searchParams;
  const facts: Array<[string, string]> = [
    [t("invoices.issueDate"), format.date(invoice.issuedAt)],
    [t("invoices.dueDate"), format.date(invoice.dueAt)],
    ...(invoice.paidAt ? [[t("invoices.paidDate"), format.date(invoice.paidAt)] as [string, string]] : []),
    ...(invoice.emailedAt ? [[t("invoices.lastSent"), format.dateTime(invoice.emailedAt)] as [string, string]] : []),
  ];

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {invoice.number}
            <StatusBadge status={invoice.status} />
          </span>
        }
        actions={
          <InvoiceActions
            canWrite={can("write")}
            providers={availableCheckoutProviders(invoice.currency)}
            invoice={{
              id: invoice.id,
              number: invoice.number,
              client: invoice.client,
              status: invoice.status,
              recipientEmail: client?.email ?? "",
            }}
          />
        }
      />
      {payment === "success" || payment === "pending" ? (
        <Notice tone="info" className="mb-5">
          {t("payments.confirming")}
        </Notice>
      ) : null}
      {payment === "cancelled" ? (
        <Notice tone="warning" className="mb-5">
          {t("payments.cancelled")}
        </Notice>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader title={t("documents.items")} />
            <DocumentLines items={readLineItems(invoice.items)} currency={invoice.currency} />
            <CardBody className="flex justify-end border-t border-line">
              <TotalsList
                className="w-full max-w-xs"
                document={{
                  currency: invoice.currency,
                  subtotal: invoice.subtotal,
                  discount: invoice.discount,
                  total: invoice.total,
                  taxes: readTaxLines(invoice),
                  taxInclusive: invoice.taxInclusive,
                }}
              />
            </CardBody>
          </Card>
          {invoice.notes ? (
            <Card>
              <CardHeader title={t("documents.notes")} />
              <CardBody className="whitespace-pre-line text-sm">{invoice.notes}</CardBody>
            </Card>
          ) : null}
        </div>
        <Card>
          <CardHeader title={t("invoices.details")} />
          <CardBody>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-muted">{t("documents.client")}</dt>
                <dd className="font-medium">
                  {client ? (
                    <Link href={`/app/clients/${client.id}`} className="text-primary-ink underline-offset-2 hover:underline">
                      {invoice.client}
                    </Link>
                  ) : (
                    invoice.client
                  )}
                </dd>
                {client?.email ? <dd className="break-all text-muted">{client.email}</dd> : null}
              </div>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
