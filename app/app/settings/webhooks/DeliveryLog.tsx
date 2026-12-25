"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Facts } from "@/components/ui/Facts";
import { Badge, Notice, type Tone } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import type { WebhookDeliveryView } from "@/lib/webhooks/service";

const TONES: Record<WebhookDeliveryView["status"], Tone> = { PENDING: "info", SUCCEEDED: "success", FAILED: "danger" };

export function DeliveryLog({ path, canRetry, onClose }: { path: string; canRetry: boolean; onClose: () => void }) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const [deliveries, setDeliveries] = useState<WebhookDeliveryView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Counting up asks for a fresh list.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<WebhookDeliveryView[]>(path, { signal: controller.signal })
      .then((list) => {
        setDeliveries(list);
        setError(null);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(describeError(failure, t));
      });
    return () => controller.abort();
  }, [path, t, version]);
  const reload = () => setVersion((current) => current + 1);

  const retry = async (id: string) => {
    try {
      await apiRequest(`${path}/${id}/retry`, { method: "POST" });
      notify({ title: t("webhooks.retryQueued"), variant: "success" });
      reload();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    }
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t("webhooks.deliveries")}
      description={t("webhooks.deliveriesDescription")}
      footer={
        <>
          <Button variant="secondary" onClick={reload}>
            {t("webhooks.refresh")}
          </Button>
          <Button onClick={onClose}>{t("common.close")}</Button>
        </>
      }
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {deliveries?.length === 0 ? <p className="text-sm text-muted">{t("webhooks.noDeliveries")}</p> : null}
      {deliveries === null && !error ? (
        <p role="status" className="text-sm text-muted">
          {t("common.loading")}
        </p>
      ) : null}
      {deliveries && deliveries.length > 0 ? (
        <ul className="divide-y divide-line">
          {deliveries.map((delivery) => (
            <li key={delivery.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <code>{delivery.eventType}</code>
                  <Badge tone={TONES[delivery.status]}>{t(`webhooks.statuses.${delivery.status}`)}</Badge>
                </p>
                <Facts
                  items={[
                    format.dateTime(new Date(delivery.createdAt)),
                    t("webhooks.attempts", { count: delivery.attempts }),
                    delivery.lastError ?? (delivery.lastStatus ? `HTTP ${delivery.lastStatus}` : null),
                    delivery.status === "PENDING" && delivery.attempts > 0 && delivery.nextAttemptAt
                      ? t("webhooks.nextAttempt", { date: format.dateTime(new Date(delivery.nextAttemptAt)) })
                      : null,
                  ]}
                />
              </div>
              {canRetry && delivery.status !== "PENDING" ? (
                <Button size="sm" variant="secondary" onClick={() => void retry(delivery.id)}>
                  {t("webhooks.sendAgain")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Dialog>
  );
}
