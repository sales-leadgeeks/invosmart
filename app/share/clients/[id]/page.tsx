import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Envelope } from "@/components/art/objects";
import { StatementForm } from "@/components/clients/StatementForm";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Pagination } from "@/components/lists/Pagination";
import { sharedPageLimit } from "@/components/share/PageLimit";
import { Letterhead, SharedPage } from "@/components/share/SharedDocument";
import { Figure } from "@/components/ui/MoneyTotals";
import { EmptyState, Section, SectionHeader } from "@/components/ui/Section";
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
      <Letterhead issuer={issuer} />
      <h1 className="type-title mt-8">{client.name}</h1>
      <div className="mb-12 mt-6 flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
        <div>
          <p className="type-label">{t("portal.balance")}</p>
          <div className="mt-1">
            <Figure totals={outstanding} first={client.currency} />
          </div>
        </div>
        {outstanding.length > 0 && client.organization?.paymentInstructions ? (
          <section>
            <h2 className="type-label">{t("pdf.howToPay")}</h2>
            <p className="mt-1 whitespace-pre-line break-words text-lg font-semibold">{client.organization.paymentInstructions}</p>
          </section>
        ) : null}
      </div>
      <div className="flex flex-col gap-12">
        {quotes.length > 0 ? (
          <Section>
            <SectionHeader title={t("portal.openQuotes")} />
            <ul className="divide-y divide-line">
              {quotes.map((quote) => (
                <li key={quote.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <span>
                    <Link href={quotePath(quote.id)} prefetch={false} className="ink-link font-medium">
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
          </Section>
        ) : null}
        <Section>
          <SectionHeader title={t("invoices.title")} />
          {invoices.length === 0 ? (
            <EmptyState art={<Envelope />} title={t("portal.noInvoices")} description={t("portal.noInvoicesHint")} />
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
                      <Link href={invoiceSharePath(invoice.id)} prefetch={false} className="ink-link">
                        {invoice.number}
                      </Link>
                      <span className="block text-xs font-normal text-muted sm:hidden">{format.date(invoice.dueAt ?? invoice.issuedAt)}</span>
                    </Td>
                    <Td className="whitespace-nowrap tabular-nums max-sm:hidden">{format.date(invoice.issuedAt)}</Td>
                    <Td className="whitespace-nowrap tabular-nums max-sm:hidden">{format.date(invoice.dueAt)}</Td>
                    <Td>
                      <StatusBadge status={invoice.status} total={invoice.total} paid={invoice.paid} credited={invoice.credited} forClient />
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
        </Section>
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
