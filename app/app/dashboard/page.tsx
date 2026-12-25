import { ArrowDownToLine, BellRing, Check, PencilLine } from "lucide-react";
import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { Travel } from "@/components/motion/Travel";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { Lottie } from "@/components/motion/Lottie";
import { GlossLink } from "@/components/ui/Gloss";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { EmptyState } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { daysLate, toCalendarDate, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { markOverdueInvoices } from "@/lib/invoices";
import { balanceDue } from "@/lib/invoices/ledger";
import { countInvoicesByStatus } from "@/lib/invoices/list";
import { loadAppPage } from "@/lib/invoices/page-data";
import { outstandingByCurrency, paymentsByCurrency } from "@/lib/invoices/revenue";
import { formatMoney } from "@/lib/money";
import { availableCheckoutProviders } from "@/lib/payments/checkout";

import { MoneyCard } from "./MoneyCard";
import { NextPanel, Tile, TileLink } from "./NextPanel";
import { Scene } from "./Scene";
import { nextStep, readScene, SCENE_COOKIE, SETUP_STEPS } from "./setup";
import { SetupChecklist } from "./SetupChecklist";
import "./dashboard.css";

/** One word of the headline. Only this page loads it. */
const serif = localFont({ src: "../../fonts/instrument-serif-italic-latin.woff2", weight: "400", style: "italic", variable: "--font-accent", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.dashboard") };
}

export default async function DashboardPage() {
  const { t, format, scope, settings, can } = await loadAppPage();
  const setup = can("manage_workspace") && !settings.setupSkipped;
  const now = new Date();
  await markOverdueInvoices(db, scope, now);
  const monthStart = toInstant(`${toCalendarDate(now, settings.timeZone).slice(0, 8)}01`, settings.timeZone);

  const [counts, received, outstanding, overdue, overdueInvoices, recentInvoices, client] = await Promise.all([
    countInvoicesByStatus(db, scope),
    paymentsByCurrency(db, { invoice: scope, paidAt: { gte: monthStart } }),
    outstandingByCurrency(db, scope),
    outstandingByCurrency(db, { ...scope, status: "OVERDUE" }),
    db.invoice.findMany({ where: { ...scope, status: "OVERDUE" }, orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: 5 }),
    db.invoice.findMany({ where: scope, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 8 }),
    setup ? db.client.findFirst({ where: scope, select: { id: true } }) : null,
  ]);
  const currency = settings.defaultCurrency;
  const done = {
    business: Boolean(settings.address),
    payment: Boolean(settings.paymentInstructions) || availableCheckoutProviders({ currency, organizationId: settings.id }).length > 0,
    client: client !== null,
    invoice: counts.ALL > 0,
    sent: counts.ALL > counts.DRAFT,
  };
  const step = setup ? nextStep(done) : undefined;
  // One thing to do next: the invoice that is late the longest, else the next step of the setup, else a new invoice.
  const [first] = overdueInvoices;
  const played = readScene((await cookies()).get(SCENE_COOKIE)?.value) !== null;

  const setupPanel = step ? <SetupChecklist workspaceId={settings.id} done={done} leads={!first} /> : null;
  const [title, accent] = [t("dashboard.title"), t("dashboard.titleAccent")];
  const [before, after] = title.split(accent);

  return (
    <Scene played={played} done={setup ? SETUP_STEPS.filter((entry) => done[entry.step]).map((entry) => entry.step) : []} className={serif.variable}>
      <h1 className="desk-title mb-18 mt-2 text-[clamp(2.25rem,1.6rem+2.4vw,3.5rem)] font-bold leading-none tracking-tight font-narrow sm:mb-24">
        {before}
        <em className="accent-word ls-ink">{accent}</em>
        {after}
      </h1>

      <div className="desk-grid">
        <div className="desk-money">
          <MoneyCard outstanding={outstanding} overdue={overdue} currency={currency} allOnTime={!first && Boolean(step)} />
        </div>

        <div className="desk-next">
          {first ? (
            <NextPanel
              title={t("dashboard.needsAttention")}
              mark={
                <span aria-hidden className="ls-icon shrink-0">
                  <BellRing className="size-6" />
                </span>
              }
              action={
                <GlossLink href={`/app/invoices/${first.id}`} className="flex-1">
                  {t("dashboard.openInvoice")}
                  <span className="sr-only"> {first.number}</span>
                </GlossLink>
              }
            >
              <ol data-tiles className="isolate grid grid-cols-1 gap-1">
                {overdueInvoices.map((invoice) => (
                  <Tile key={invoice.id} lit={invoice === first}>
                    <div className="min-w-0 flex-1">
                      <TileLink href={`/app/invoices/${invoice.id}`} title={invoice.client}>
                        {invoice.client}
                      </TileLink>
                      <p className="text-sm tabular-nums text-muted">{invoice.number}</p>
                    </div>
                    <div className="whitespace-nowrap text-right tabular-nums">
                      <p className="text-lg font-bold font-narrow">{formatMoney(balanceDue(invoice), invoice.currency)}</p>
                      <p className="text-sm font-semibold text-danger">{t("dashboard.daysLate", { days: invoice.dueAt ? daysLate(invoice.dueAt, now, settings.timeZone) : 0 })}</p>
                    </div>
                  </Tile>
                ))}
              </ol>
            </NextPanel>
          ) : (
            (setupPanel ?? (
              <NextPanel
                title={t("dashboard.nothingOverdue")}
                mark={
                  <span aria-hidden className="ls-icon shrink-0">
                    <Check className="size-7" strokeWidth={3} />
                  </span>
                }
                action={
                  can("write") ? (
                    <GlossLink href="/app/invoices/new" className="flex-1">
                      {t("nav.newInvoice")}
                    </GlossLink>
                  ) : null
                }
              />
            ))
          )}
        </div>

        <div className="desk-facts grid grid-cols-1 gap-8">
          {first ? setupPanel : null}
          <div className="ls-well grid grid-cols-1 gap-6 p-5 sm:max-xl:grid-cols-2 sm:p-7 xl:gap-8">
            <Fact href="/app/receipts" label={t("dashboard.receivedThisMonth")} icon={<ArrowDownToLine className="size-6" />}>
              <MoneyTotals totals={received} emptyCurrency={currency} />
            </Fact>
            <Fact href="/app/invoices?status=DRAFT" label={t("dashboard.drafts")} icon={<PencilLine className="size-6" />} hues={{ "--a": "var(--c2)", "--b": "var(--c3)" }}>
              <p className="tabular-nums">{format.number(counts.DRAFT)}</p>
            </Fact>
          </div>
        </div>

        <div className="desk-recent isolate pt-5">
          <section className="ls-card ls-stack p-2.5">
            <header className="flex flex-wrap items-center justify-between gap-3 px-3.5 pb-3.5 pt-3">
              <h2 className="text-xl">{t("dashboard.recentInvoices")}</h2>
              {counts.ALL > 0 ? (
                <Link href="/app/invoices" className="ls-card pill">
                  {t("dashboard.viewAll")}
                </Link>
              ) : null}
            </header>
            <div className="ls-well @container px-3.5 py-1.5 sm:px-5">
              {recentInvoices.length === 0 ? (
                <EmptyState
                  art={<Lottie name="sleeping-envelope" />}
                  title={t("invoices.empty")}
                  description={t("invoices.emptyDescription")}
                  action={
                    can("write") ? (
                      <Link href="/app/invoices/new" className="ls-card pill">
                        {t("nav.newInvoice")}
                      </Link>
                    ) : null
                  }
                  className="border-none!"
                />
              ) : (
                <Table label={t("dashboard.recentInvoices")}>
                  <thead>
                    <tr>
                      <Th>{t("invoices.number")}</Th>
                      <Th className="@max-[34rem]:hidden">{t("invoices.dueDate")}</Th>
                      <Th className="@max-[27rem]:hidden">{t("common.status")}</Th>
                      <Th numeric>{t("invoices.total")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentInvoices.map((invoice) => {
                      const status = <StatusBadge status={invoice.status} total={invoice.total} paid={invoice.paid} credited={invoice.credited} />;
                      return (
                        <Tr key={invoice.id} className="last:border-b-0">
                          <Td className="w-full max-w-0 py-1.5! leading-snug">
                            <Link href={`/app/invoices/${invoice.id}`} className="font-semibold tabular-nums">
                              <Travel oneWay name={`document:${invoice.id}`} className="ink-link inline-block">
                                {invoice.number}
                              </Travel>
                            </Link>
                            <span className="block truncate text-muted" title={invoice.client}>
                              {invoice.client}
                            </span>
                          </Td>
                          <Td className="whitespace-nowrap tabular-nums @max-[34rem]:hidden">{format.date(invoice.dueAt)}</Td>
                          <Td className="@max-[27rem]:hidden">{status}</Td>
                          <Td numeric className="whitespace-nowrap font-semibold">
                            {formatMoney(invoice.total, invoice.currency)}
                            {/* No room for a column of its own. */}
                            <span className="flex justify-end @min-[27rem]:hidden">{status}</span>
                          </Td>
                        </Tr>
                      );
                    })}
                  </tbody>
                </Table>
              )}
            </div>
          </section>
        </div>
      </div>
    </Scene>
  );
}

type FactProps = { href: string; label: string; icon: ReactNode; /** The two hues of its tile. */ hues?: Record<"--a" | "--b", string>; children: ReactNode };

/** A smaller figure next to its jelly tile. */
const Fact = ({ href, label, icon, hues, children }: FactProps) => (
  <div className="flex items-center gap-4">
    <span aria-hidden className="ls-icon shrink-0" style={hues as CSSProperties}>
      {icon}
    </span>
    <dl>
      <dt className="type-label">
        <Link href={href} className="ink-link">
          {label}
        </Link>
      </dt>
      <dd className="text-[1.75rem] font-bold leading-tight font-narrow xl:text-4xl">{children}</dd>
    </dl>
  </div>
);
