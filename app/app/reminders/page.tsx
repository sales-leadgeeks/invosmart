import type { Metadata } from "next";
import Link from "next/link";

import { Calendar } from "@/components/art/objects";
import { ListToolbar } from "@/components/lists/ListToolbar";
import { NoResults } from "@/components/lists/NoResults";
import { Pagination } from "@/components/lists/Pagination";
import { StatusTabs } from "@/components/lists/StatusTabs";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, EmptyState, Notice, PageHeader, Section, SectionHeader, type Tone } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";
import type { MessageKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { listHref, type SearchParams } from "@/lib/lists";
import { readChannels, type ReminderChannel } from "@/lib/reminders/channels";
import { listReminderDeliveries, parseReminderListQuery, REMINDER_STATES, type ReminderDeliveryView, type ReminderState } from "@/lib/reminders/health";
import { whatsAppConfig } from "@/lib/whatsapp/client";
import { isWebhookStorageConfigured } from "@/lib/webhooks/service";

import { RetryButton } from "./RetryButton";
import { RuleManager } from "./RuleManager";
import { SlackConnection } from "./SlackConnection";

const BASE_PATH = "/app/reminders";
const TONES: Record<ReminderState, Tone> = { waiting: "info", sent: "success", failed: "danger", skipped: "neutral" };

/** Reasons a member can act on; the rest is shown as a general failure. */
const REASONS: Record<string, MessageKey> = {
  missing_recipient: "reminders.reasons.missing_recipient",
  missing_phone: "reminders.reasons.missing_phone",
  recipient_bounced: "reminders.reasons.recipient_bounced",
  recipient_complained: "reminders.reasons.recipient_complained",
  email_bounced: "reminders.reasons.recipient_bounced",
  email_suppressed: "reminders.reasons.recipient_bounced",
  email_complained: "reminders.reasons.recipient_complained",
  email_not_configured: "reminders.reasons.not_configured",
  whatsapp_not_configured: "reminders.reasons.not_configured",
  whatsapp_131026: "reminders.reasons.not_on_whatsapp",
  slack_not_configured: "reminders.reasons.slack_not_connected",
  paid_invoice: "reminders.reasons.paid_invoice",
};

const stateOf = ({ status }: ReminderDeliveryView): ReminderState =>
  status === "SENT" ? "sent" : status === "FAILED" ? "failed" : status === "SKIPPED" ? "skipped" : "waiting";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("reminders.title") };
}

export default async function RemindersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, organizationId, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parseReminderListQuery(params);
  const [rules, slack, { deliveries, counts, pagination }] = await Promise.all([
    db.invoiceReminderRule.findMany({ where: { organizationId }, orderBy: [{ offsetDays: "asc" }, { createdAt: "asc" }] }),
    db.workspaceNotificationEndpoint.findFirst({ where: { organizationId, type: "SLACK" }, select: { id: true, enabled: true } }),
    listReminderDeliveries(db, organizationId, query),
  ]);
  const manage = can("manage_workspace");
  const available: Record<ReminderChannel, boolean> = { EMAIL: isEmailConfigured(), WHATSAPP: whatsAppConfig() !== null, SLACK: slack?.enabled === true };
  const reason = ({ errorCode }: ReminderDeliveryView) => (errorCode ? t(REASONS[errorCode] ?? "reminders.reasons.other", { code: errorCode }) : null);

  return (
    <>
      <PageHeader title={t("reminders.title")} description={t("reminders.description")} />
      <div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Section className="min-w-0">
          <SectionHeader title={t("reminders.deliveries")} actions={can("write") && counts.failed > 0 ? <RetryButton count={counts.failed} /> : null} />
          {counts.all === 0 && !query.q ? (
            <EmptyState
              art={<Calendar />}
              title={t("reminders.empty")}
              description={t(rules.length === 0 ? "reminders.emptyNoRules" : "reminders.emptyDescription")}
              action={
                <ButtonLink href={rules.length === 0 && manage ? "#rules" : "/app/invoices"} variant="secondary">
                  {t(rules.length === 0 && manage ? "reminders.addRule" : "lists.toInvoices")}
                </ButtonLink>
              }
            />
          ) : (
            <>
              <StatusTabs
                label={t("common.status")}
                tabs={(["all", ...REMINDER_STATES] as const).map((state) => ({
                  key: state,
                  label: state === "all" ? t("common.all") : t(`reminders.states.${state}`),
                  count: counts[state],
                  href: listHref(BASE_PATH, params, { status: state === "all" ? null : state, page: null }),
                  current: (query.state ?? "all") === state,
                }))}
              />
              <ListToolbar searchLabel={t("invoices.search")} />
              {deliveries.length === 0 ? (
                <NoResults t={t} href={BASE_PATH} />
              ) : (
                <Table label={t("reminders.deliveries")}>
                  <thead>
                    <tr>
                      <Th>{t("invoices.number")}</Th>
                      <Th className="max-sm:hidden">{t("reminders.channel")}</Th>
                      <Th className="max-md:hidden">{t("reminders.scheduled")}</Th>
                      <Th>{t("common.status")}</Th>
                      <Th>
                        <span className="sr-only">{t("reminders.retry")}</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveries.map((delivery) => {
                      const { invoice, scheduledAt } = delivery.occurrence;
                      const state = stateOf(delivery);
                      const open = ["SENT", "UNPAID", "OVERDUE"].includes(invoice.status);
                      return (
                        <Tr key={delivery.id}>
                          <Td>
                            <Link href={`/app/invoices/${invoice.id}`} className="whitespace-nowrap ink-link font-medium">
                              {invoice.number}
                            </Link>
                            <span className="type-label block">{invoice.client}</span>
                            <span className="type-label block md:hidden">
                              {t(`reminders.channels.${delivery.channel as ReminderChannel}`)}, {format.dateTime(scheduledAt)}
                            </span>
                          </Td>
                          <Td className="max-sm:hidden">{t(`reminders.channels.${delivery.channel as ReminderChannel}`)}</Td>
                          <Td className="whitespace-nowrap max-md:hidden">{format.dateTime(scheduledAt)}</Td>
                          <Td>
                            <Badge tone={TONES[state]}>{delivery.deliveredAt ? t("reminders.states.delivered") : t(`reminders.states.${state}`)}</Badge>
                            {reason(delivery) ? <span className="mt-1 block max-w-64 type-label">{reason(delivery)}</span> : null}
                          </Td>
                          <Td numeric>{state === "failed" && open && can("write") ? <RetryButton id={delivery.id} /> : null}</Td>
                        </Tr>
                      );
                    })}
                  </tbody>
                </Table>
              )}
              <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
            </>
          )}
        </Section>
        <div id="rules" className="flex min-w-0 flex-col gap-10">
          {!available.EMAIL ? <Notice tone="warning">{t("errors.EMAIL_NOT_CONFIGURED")}</Notice> : null}
          <RuleManager
            workspaceId={organizationId}
            canManage={manage}
            available={available}
            rules={rules.map(({ id, name, offsetDays, channels, enabled }) => ({ id, name, offsetDays, channels: readChannels(channels), enabled }))}
          />
          {manage ? <SlackConnection workspaceId={organizationId} endpoint={slack} configured={isWebhookStorageConfigured()} /> : null}
        </div>
      </div>
    </>
  );
}
