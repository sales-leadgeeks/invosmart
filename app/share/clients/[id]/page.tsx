import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StatementForm } from "@/components/clients/StatementForm";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Pagination } from "@/components/lists/Pagination";
import { sharedPageLimit } from "@/components/share/PageLimit";
import { SharedPage } from "@/components/share/SharedDocument";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/Card";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { openPortal, portalScope } from "@/lib/clients/portal";
import { toCalendarDate, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { balanceDue } from "@/lib/invoices/ledger";
import { invoiceSharePath } from "@/lib/invoices/send";
import { firstParam, pageInfo, pageWindow, parseListQuery, type SearchParams } from "@/lib/lists";
import { outstandingByCurrency } from "@/lib/invoices/revenue";
import { formatMoney } from "@/lib/money";
import { quotePath } from "@/lib/quotes/share";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("portal.title"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Everything one client was billed, behind one signed link. */
export default async function ClientPortalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const limited = await sharedPageLimit();
  if (limited) return limited;
  const token = firstParam(query.token);
  const client = await openPortal(db, id, token);
  if (!client || !token) notFound();

  const timeZone = documentTimeZone(client);
  const scope = { ...portalScope(client), clientId: client.id };
  const visible = { ...scope, status: { not: "DRAFT" as const } };
  const paging = parseListQuery({ page: query.page }, ["issued"], { sort: "issued", dir: "desc" });
  const today = toCalendarDate(new Date(), timeZone);
  const [{ t, format }, outstanding, invoices, total, currencies, quotes] = await Promise.all([
    getI18n(timeZone),
    outstandingByCurrency(db, scope),
    db.invoice.findMany({ where: visible, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], ...pageWindow(paging) }),
    db.invoice.count({ where: visible }),
    db.invoice.groupBy({ by: ["currency"], where: visible, orderBy: { currency: "asc" } }),
    client.organizationId
      ? db.quote.findMany({
          where: { organizationId: client.organizationId, clientId: client.id, status: "SENT", OR: [{ validUntil: null }, { validUntil: { gte: today } }] },
          orderBy: [{ createdAt: "desc" }],
          take: 20,
        })
      : [],
  ]);
  const issuer = issuerOf(client);

  return (
    <SharedPage t={t}>
      <header className="mb-5">
        <p className="font-semibold">{issuer.name}</p>
        {issuer.address ? <p className="whitespace-pre-line text-sm text-muted">{issuer.address}</p> : null}
        <h1 className="mt-4 text-2xl">{client.name}</h1>
      </header>
      <div className="flex flex-col gap-5">
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{t("portal.balance")}</p>
            <div className="mt-1 text-2xl font-semibold">
              <MoneyTotals totals={outstanding} emptyCurrency={client.currency} />
            </div>
            {outstanding.length > 0 && client.organization?.paymentInstructions ? (
              <div className="mt-4 text-sm">
                <h2 className="text-sm text-muted">{t("pdf.howToPay")}</h2>
                <p className="mt-1 whitespace-pre-line break-words">{client.organization.paymentInstructions}</p>
              </div>
            ) : null}
          </CardBody>
        </Card>
        {quotes.length > 0 ? (
          <Card>
            <CardHeader title={t("portal.openQuotes")} />
            <ul className="divide-y divide-line">
              {quotes.map((quote) => (
                <li key={quote.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
                  <span>
                    <Link href={quotePath(quote.id)} prefetch={false} className="font-medium text-primary-ink underline-offset-2 hover:underline">
                      {quote.number}
                    </Link>
                    {quote.validUntil ? (
                      <span className="block text-muted">
                        {t("quotes.validUntil")}: {format.date(toInstant(quote.validUntil, timeZone))}
                      </span>
                    ) : null}
                  </span>
                  <span className="font-medium tabular-nums">{formatMoney(quote.total, quote.currency)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Card>
          <CardHeader title={t("invoices.title")} />
          {invoices.length === 0 ? (
            <EmptyState title={t("portal.noInvoices")} />
          ) : (
            <Table label={t("invoices.title")}>
              <thead>
                <tr>
                  <Th>{t("invoices.number")}</Th>
                  <Th className="max-sm:hidden">{t("invoices.issueDate")}</Th>
                  <Th className="max-sm:hidden">{t("invoices.dueDate")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th numeric>{t("invoices.balanceDue")}</Th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <Tr key={invoice.id}>
                    <Td className="whitespace-nowrap font-medium">
                      <Link href={invoiceSharePath(invoice.id)} prefetch={false} className="text-primary-ink underline-offset-2 hover:underline">
                        {invoice.number}
                      </Link>
                      <span className="block text-xs font-normal text-muted sm:hidden">{format.date(invoice.dueAt ?? invoice.issuedAt)}</span>
                    </Td>
                    <Td className="whitespace-nowrap text-muted max-sm:hidden">{format.date(invoice.issuedAt)}</Td>
                    <Td className="whitespace-nowrap text-muted max-sm:hidden">{format.date(invoice.dueAt)}</Td>
                    <Td>
                      <StatusBadge status={invoice.status} partiallyPaid={invoice.paid > 0} />
                    </Td>
                    <Td numeric className="whitespace-nowrap font-medium">
                      {formatMoney(balanceDue(invoice), invoice.currency)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination info={pageInfo(paging, total)} basePath={`/share/clients/${encodeURIComponent(id)}`} params={{ token, page: query.page }} t={t} />
        </Card>
        {total > 0 ? (
          <StatementForm
            action={`/api/share/clients/${encodeURIComponent(id)}/statement`}
            token={token}
            currencies={currencies.map(({ currency }) => currency)}
            currency={client.currency}
            from={`${today.slice(0, 4)}-01-01`}
            to={today}
            t={t}
          />
        ) : null}
      </div>
    </SharedPage>
  );
}
