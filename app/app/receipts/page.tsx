import type { Metadata } from "next";
import Link from "next/link";

import { Coins } from "@/components/art/objects";
import { MovingRows } from "@/components/motion/MovingRows";
import { ListCard } from "@/components/lists/ListCard";
import { ListToolbar } from "@/components/lists/ListToolbar";
import { NoResults } from "@/components/lists/NoResults";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { ReceiptAction } from "@/components/receipts/ReceiptAction";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageHeader } from "@/components/ui/Section";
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
            <ButtonLink href="/app/receipts/scan" variant="secondary">
              {t("receipts.scanAction")}
            </ButtonLink>
          ) : null
        }
      />
      <ListCard>
        {empty ? (
          <EmptyState art={<Coins />} title={t("receipts.empty")} description={t("receipts.emptyDescription")} action={<ButtonLink href="/app/invoices" variant="secondary">{t("lists.toInvoices")}</ButtonLink>} />
        ) : (
          <>
            <ListToolbar searchLabel={t("receipts.search")} />
            {payments.length === 0 ? (
              <NoResults t={t} href={BASE_PATH} />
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
                    <SortableTh sort="invoice" className="max-sm:pl-0" {...sortable}>
                      {t("invoices.number")}
                    </SortableTh>
                    <Th className="max-xl:hidden">{t("payments.method")}</Th>
                    <SortableTh sort="amount" numeric {...sortable}>
                      {t("payments.amount")}
                    </SortableTh>
                    <Th>{t("receipts.receipt")}</Th>
                  </tr>
                </thead>
                <MovingRows>
                  {payments.map((payment) => {
                    const methodKey = paymentMethodKey(payment.method);
                    const [receipt] = payment.receipts;
                    return (
                      <Tr key={payment.id} data-row={payment.id}>
                        <Td className="whitespace-nowrap max-md:hidden">{format.date(payment.paidAt)}</Td>
                        <Td className="min-w-36 max-sm:hidden">{payment.invoice.client}</Td>
                        <Td className="whitespace-nowrap font-medium max-sm:pl-0">
                          <Link href={`/app/invoices/${payment.invoice.id}`} className="ink-link">
                            {payment.invoice.number}
                          </Link>
                          <span className="block max-w-32 truncate text-xs font-normal text-muted sm:hidden">{payment.invoice.client}</span>
                        </Td>
                        <Td className="max-xl:hidden">{methodKey ? t(methodKey) : (payment.method ?? "–")}</Td>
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
                </MovingRows>
              </Table>
            )}
            <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
          </>
        )}
      </ListCard>
    </>
  );
}
