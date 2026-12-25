import type { Metadata } from "next";

import { Envelope } from "@/components/art/objects";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageHeader, Rows, Section } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { getMuted, listNotifications } from "@/lib/notifications/service";

import { MarkAllRead } from "./MarkAllRead";
import { NotificationPreferences } from "./NotificationPreferences";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("notifications.title") };
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const [{ t, organizationId, userId }, { before }] = await Promise.all([loadAppPage(), searchParams]);
  const [{ notifications, nextCursor }, muted] = await Promise.all([
    listNotifications(db, { userId, organizationId }, { before: before?.slice(0, 64), take: 30 }),
    getMuted(db, userId),
  ]);
  return (
    <>
      <PageHeader title={t("notifications.title")} actions={notifications.some(({ readAt }) => readAt === null) ? <MarkAllRead /> : null} />
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Section>
          {notifications.length === 0 ? (
            <EmptyState art={<Envelope />} title={t("notifications.empty")} description={t("notifications.emptyDescription")} action={<ButtonLink href="/app/invoices" variant="secondary">{t("lists.toInvoices")}</ButtonLink>} />
          ) : (
            <Rows>
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <NotificationItem notification={notification} />
                </li>
              ))}
            </Rows>
          )}
          {before || nextCursor ? (
            <div className="flex justify-between gap-2 pt-4">
              {before ? (
                <ButtonLink variant="secondary" size="sm" href="/app/notifications">
                  {t("notifications.newest")}
                </ButtonLink>
              ) : (
                <span />
              )}
              {nextCursor ? (
                <ButtonLink variant="secondary" size="sm" href={`/app/notifications?before=${nextCursor}`}>
                  {t("notifications.older")}
                </ButtonLink>
              ) : null}
            </div>
          ) : null}
        </Section>
        <NotificationPreferences initialMuted={muted} />
      </div>
    </>
  );
}
