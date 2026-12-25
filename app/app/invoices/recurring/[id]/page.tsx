import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DocumentLines } from "@/components/documents/DocumentLines";
import { TotalsList } from "@/components/documents/TotalsList";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Card, CardBody, CardHeader, Notice, PageHeader } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { readLineItems } from "@/lib/invoices/documents";
import { loadAppPage } from "@/lib/invoices/page-data";
import { formatMoney } from "@/lib/money";
import { frequencyOf, upcoming } from "@/lib/recurring/schedule";
import { readTaxLines } from "@/lib/tax";

import { RecurringStatusBadge } from "../RecurringStatusBadge";
import { RecurringActions } from "./RecurringActions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("recurring.title") };
}

export default async function RecurringDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, format, organizationId, can } = await loadAppPage();
  const { id } = await params;
  const schedule = await db.recurringInvoice.findFirst({ where: { id, organizationId } });
  if (!schedule) notFound();
  const invoices = await db.invoice.findMany({ where: { recurringId: id, organizationId }, orderBy: { recurringOn: "desc" }, take: 24 });
  const date = (value: string | null) => (value ? format.date(toInstant(value, format.timeZone)) : "–");
  const next = schedule.status === "ACTIVE" ? upcoming(schedule, schedule.position, 4) : [];
  const facts: Array<[string, string]> = [
    [t("recurring.frequency"), t(`recurring.frequencies.${frequencyOf(schedule)}`)],
    [t("recurring.startOn"), date(schedule.startOn)],
    [t("recurring.endOn"), date(schedule.endOn)],
    [t("recurring.dueInDays"), schedule.dueInDays === null ? "–" : String(schedule.dueInDays)],
    [t("recurring.autoSend"), t(schedule.autoSend ? "common.yes" : "common.no")],
  ];

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {schedule.client}
            <RecurringStatusBadge status={schedule.status} />
          </span>
        }
        actions={can("write") ? <RecurringActions id={schedule.id} status={schedule.status} /> : null}
      />
      {schedule.lastError ? (
        <Notice tone="danger" className="mb-5" title={t("recurring.failedTitle")}>
          {t("recurring.failedDescription")}
        </Notice>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader title={t("documents.items")} />
            <DocumentLines items={readLineItems(schedule.items)} currency={schedule.currency} />
            <CardBody className="flex justify-end border-t border-line">
              <TotalsList
                className="w-full max-w-xs"
                document={{
                  currency: schedule.currency,
                  subtotal: schedule.subtotal,
                  discount: schedule.discount,
                  total: schedule.total,
                  taxes: readTaxLines(schedule),
                  taxInclusive: schedule.taxInclusive,
                }}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("recurring.created")} />
            {invoices.length === 0 ? (
              <CardBody className="text-sm text-muted">{t("recurring.noneCreated")}</CardBody>
            ) : (
              <Table label={t("recurring.created")}>
                <thead>
                  <tr>
                    <Th>{t("invoices.number")}</Th>
                    <Th>{t("invoices.issueDate")}</Th>
                    <Th>{t("common.status")}</Th>
                    <Th numeric>{t("invoices.total")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <Tr key={invoice.id}>
                      <Td className="whitespace-nowrap font-medium">
                        <Link href={`/app/invoices/${invoice.id}`} className="text-primary-ink underline-offset-2 hover:underline">
                          {invoice.number}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{format.date(invoice.issuedAt)}</Td>
                      <Td>
                        <StatusBadge status={invoice.status} partiallyPaid={invoice.paid > 0} />
                      </Td>
                      <Td numeric className="whitespace-nowrap">
                        {formatMoney(invoice.total, invoice.currency)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
        <Card>
          <CardHeader title={t("recurring.schedule")} />
          <CardBody>
            <dl className="flex flex-col gap-3 text-sm">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
              <div>
                <dt className="text-muted">{t("recurring.next")}</dt>
                {next.length > 0 ? next.map((value) => <dd key={value} className="font-medium">{date(value)}</dd>) : <dd className="font-medium">{t("recurring.noNext")}</dd>}
              </div>
            </dl>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
