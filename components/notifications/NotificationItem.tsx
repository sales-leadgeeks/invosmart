"use client";

import Link from "next/link";

import { Mark } from "@/components/ui/Mark";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { NotificationData, NotificationType } from "@/lib/notifications/types";

export type NotificationView = { id: string; type: string; data: unknown; href: string; readAt: string | Date | null; createdAt: string | Date };

/** One notification as a link to what it is about. */
export function NotificationItem({ notification, onOpen }: { notification: NotificationView; onOpen?: () => void }) {
  const { t, format } = useTranslation();
  const type = notification.type as NotificationType;
  const { amount, currency, ...values } = notification.data as NotificationData;
  const unread = notification.readAt === null;
  return (
    <Link href={notification.href} onClick={onOpen} className="flex gap-3 px-3 py-2.5 transition-colors duration-feedback hover:bg-overlay/8">
      {/* Read ones are only outlined, like an invoice that nothing was paid on. */}
      <Mark share={unread ? 1 : 0} className="mt-1.5 text-primary-ink" />
      <span className="min-w-0 flex-1">
        <span className={cn("block break-words", unread && "font-semibold")}>
          {t(`notifications.types.${type}`, {
            ...values,
            ...(amount !== undefined && currency ? { amount: formatMoney(amount, currency) } : {}),
          })}
        </span>
        <span className="mt-0.5 block type-label">{format.dateTime(new Date(notification.createdAt))}</span>
      </span>
      {unread ? <span className="sr-only">{t("notifications.unread")}</span> : null}
    </Link>
  );
}
