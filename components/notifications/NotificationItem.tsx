"use client";

import Link from "next/link";

import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { NotificationData, NotificationType } from "@/lib/notifications/types";

export type NotificationView = { id: string; type: string; data: unknown; href: string; readAt: string | Date | null; createdAt: string | Date };

/** One notification as a link to what it is about. */
export function NotificationItem({ notification, onOpen, className }: { notification: NotificationView; onOpen?: () => void; className?: string }) {
  const { t, format } = useTranslation();
  const type = notification.type as NotificationType;
  const { amount, currency, ...values } = notification.data as NotificationData;
  const unread = notification.readAt === null;
  return (
    <Link href={notification.href} onClick={onOpen} className={cn("block py-2.5 transition-colors duration-feedback hover:bg-overlay/8", className)}>
      <span className={cn("block break-words", unread && "font-bold")}>
        {t(`notifications.types.${type}`, {
          ...values,
          ...(amount !== undefined && currency ? { amount: formatMoney(amount, currency) } : {}),
        })}
      </span>
      <span className="type-label mt-0.5 block">{format.dateTime(new Date(notification.createdAt))}</span>
      {unread ? <span className="sr-only">{t("notifications.unread")}</span> : null}
    </Link>
  );
}
