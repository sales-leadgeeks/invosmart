import { Receipt, ScanLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ListToolbar } from "@/components/lists/ListToolbar";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { ReceiptAction } from "@/components/receipts/ReceiptAction";
import { ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import type { SearchParams } from "@/lib/lists";
import { formatMoney } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payments/methods";
import { areReceiptsEnabled } from "@/lib/receipts/guards";
import { listPayments, parsePaymentListQuery } from "@/lib/receipts/list";

const BASE_PATH = "/app/receipts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("receipts.title") };
}

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, scope, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parsePaymentListQuery(params);
  const { payments, pagination } = await listPayments(db, scope, query);
  const empty = pagination.total === 0 && !query.q;
  const canCreate = can("write") && areReceiptsEnabled();
  const sortable = { query, basePath: BASE_PATH, params };

  return (
    <>
      <PageHeader
        title={t("receipts.title")}
        description={t("receipts.description")}
        actions={
          can("write") ? (
            <ButtonLink href="/app/receipts/scan" variant="secondary" icon={<ScanLine className="size-4" aria-hidden />}>
              {t("receipts.scanAction")}
            </ButtonLink>
          ) : null
        }
      />
      <Card>
        {empty ? (
          <EmptyState icon={<Receipt aria-hidden />} title={t("receipts.empty")} description={t("receipts.emptyDescription")} />
        ) : (
          <>
            <ListToolbar searchLabel={t("receipts.search")} />
            {payments.length === 0 ? (
              <EmptyState title={t("lists.noResults")} description={t("lists.noResultsDescription")} />
            ) : (
              <Table label={t("receipts.title")}>
                <thead>
                  <tr>
                    <SortableTh sort="paid" className="max-md:hidden" {...sortable}>
                      {t("payments.date")}
                    </SortableTh>
                    <SortableTh sort="client" className="max-sm:hidden" {...sortable}>
                      {t("documents.client")}
                    </SortableTh>
                    <SortableTh sort="invoice" className="max-sm:pl-4" {...sortable}>
                      {t("invoices.number")}
                    </SortableTh>
                    <Th className="max-lg:hidden">{t("payments.method")}</Th>
                    <SortableTh sort="amount" numeric {...sortable}>
                      {t("payments.amount")}
                    </SortableTh>
                    <Th>{t("receipts.receipt")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => {
                    const methodKey = paymentMethodKey(payment.method);
                    const [receipt] = payment.receipts;
                    return (
                      <Tr key={payment.id}>
                        <Td className="whitespace-nowrap text-muted max-md:hidden">{format.date(payment.paidAt)}</Td>
                        <Td className="min-w-36 max-sm:hidden">{payment.invoice.client}</Td>
                        <Td className="whitespace-nowrap font-medium max-sm:pl-4">
                          <Link href={`/app/invoices/${payment.invoice.id}`} className="text-primary-ink underline-offset-2 hover:underline">
                            {payment.invoice.number}
                          </Link>
                          <span className="block max-w-32 truncate text-xs font-normal text-muted sm:hidden">{payment.invoice.client}</span>
                        </Td>
                        <Td className="max-lg:hidden">{methodKey ? t(methodKey) : (payment.method ?? "–")}</Td>
                        <Td numeric className="whitespace-nowrap font-medium">
                          {formatMoney(payment.paidAmount, payment.paidCurrency)}
                          {payment.refundedAmount > 0 ? (
                            <span className="block text-xs font-normal text-warning">
                              {t("payments.refunded", { amount: formatMoney(payment.refundedAmount, payment.paidCurrency) })}
                            </span>
                          ) : null}
                        </Td>
                        <Td>
                          <ReceiptAction
                            paymentId={payment.id}
                            receipt={receipt ? { id: receipt.id, number: receipt.receiptNo, verifyToken: receipt.verifyToken } : null}
                            canCreate={canCreate && payment.refundedAmount < payment.paidAmount}
                          />
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
            <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
          </>
        )}
      </Card>
    </>
  );
}
