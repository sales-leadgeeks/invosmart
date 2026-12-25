"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { Button } from "@/components/ui/Button";
import { Popover } from "@/components/ui/Popover";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { RemindersIcon } from "@/components/art/icons";
import { NotificationItem, type NotificationView } from "./NotificationItem";
import { useUnread } from "./useUnread";

const Panel = ({ unread, setUnread, close }: { unread: number; setUnread: (count: number) => void; close: () => void }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<NotificationView[]>("/api/notifications", { signal: controller.signal })
      .then((list) => setItems(list.slice(0, 8)))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const markRead = async (body: { all: true } | { id: string }) => {
    const { unread: left } = await apiRequest<{ unread: number }>("/api/notifications", { method: "PATCH", body }).catch(() => ({ unread }));
    setUnread(left);
    setItems((current) => current?.map((item) => ("all" in body || item.id === body.id ? { ...item, readAt: item.readAt ?? new Date().toISOString() } : item)) ?? null);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-1.5">
        <p className="text-sm font-semibold">{t("notifications.title")}</p>
        {unread > 0 ? (
          <Button size="sm" variant="ghost" onClick={() => void markRead({ all: true })}>
            {t("notifications.markAllRead")}
          </Button>
        ) : null}
      </div>
      {items === null ? (
        <p className="px-3 py-4 text-muted" role="status">
          {t(failed ? "notifications.loadFailed" : "common.loading")}
        </p>
      ) : items.length === 0 ? (
        <p className="px-3 py-4 text-muted">{t("notifications.empty")}</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <NotificationItem
                notification={item}
                onOpen={() => {
                  if (!item.readAt) void markRead({ id: item.id });
                  close();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <Link href="/app/notifications" onClick={close} className="ink-link mt-1 block border-t border-line px-3 pb-1.5 pt-2.5">
        {t("notifications.viewAll")}
      </Link>
    </>
  );
};

export function NotificationBell() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { unread, setUnread } = useUnread(workspace?.id);
  if (!workspace) return null;
  return (
    <>
      <Popover
        label={unread > 0 ? t("notifications.bellUnread", { count: unread }) : t("notifications.title")}
        triggerClassName="moves relative"
        panelClassName="w-88 lg:left-0 lg:right-auto max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:w-auto"
        trigger={
          <>
            <RemindersIcon />
            {unread > 0 ? (
              <span aria-hidden className="absolute right-0 top-0.5 min-w-4 rounded-full bg-primary-fill px-1 text-center text-[0.6875rem] font-semibold leading-4 text-on-primary">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </>
        }
      >
        {(close) => <Panel unread={unread} setUnread={setUnread} close={close} />}
      </Popover>
      <span className="sr-only" aria-live="polite">
        {unread > 0 ? t("notifications.bellUnread", { count: unread }) : ""}
      </span>
    </>
  );
}
