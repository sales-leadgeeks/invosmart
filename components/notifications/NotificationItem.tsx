"use client";

import { AlertTriangle, Banknote, BadgeCheck, Clock3, FileX2, Undo2, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { NotificationData, NotificationType } from "@/lib/notifications/types";

export type NotificationView = { id: string; type: string; data: unknown; href: string; readAt: string | Date | null; createdAt: string | Date };

const ICONS: Record<NotificationType, LucideIcon> = {
  paymentReceived: Banknote,
  paymentRefunded: Undo2,
  paymentReview: AlertTriangle,
  paymentDisputed: AlertTriangle,
  quoteAccepted: BadgeCheck,
  quoteDeclined: FileX2,
  invoiceOverdue: Clock3,
  invoicesOverdue: Clock3,
  reminderFailed: AlertTriangle,
  emailBounced: AlertTriangle,
  recurringFailed: AlertTriangle,
  webhookDisabled: AlertTriangle,
  memberJoined: UserPlus,
};

/** One notification as a link to what it is about. */
export function NotificationItem({ notification, onOpen }: { notification: NotificationView; onOpen?: () => void }) {
  const { t, format } = useTranslation();
  const type = notification.type as NotificationType;
  const { amount, currency, ...values } = notification.data as NotificationData;
  const Icon = ICONS[type] ?? AlertTriangle;
  const unread = notification.readAt === null;
  return (
    <Link href={notification.href} onClick={onOpen} className={cn("flex gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-overlay/8", unread && "bg-primary/8")}>
      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className={cn("block break-words", unread && "font-medium")}>
          {t(`notifications.types.${type}`, {
            ...values,
            ...(amount !== undefined && currency ? { amount: formatMoney(amount, currency) } : {}),
          })}
        </span>
        <span className="mt-0.5 block text-xs text-muted">{format.dateTime(new Date(notification.createdAt))}</span>
      </span>
      {unread ? (
        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary-ink">
          <span className="sr-only">{t("notifications.unread")}</span>
        </span>
      ) : null}
    </Link>
  );
}
