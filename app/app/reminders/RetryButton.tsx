"use client";

import { RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** Queues one failed reminder again, or all of them when `count` is given. */
export function RetryButton({ id, count }: { id: string; count?: undefined } | { id?: undefined; count: number }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { queued } = await apiRequest<{ queued: number }>(id ? `/api/reminders/${id}/retry` : "/api/reminders/retry", { method: "POST" });
      notify({ title: t("reminders.queued", { count: queued }), variant: "success" });
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" variant="secondary" loading={busy} icon={<RotateCw className="size-4" aria-hidden />} onClick={() => void run()}>
      {id ? t("reminders.retry") : t("reminders.retryAll", { count: count ?? 0 })}
    </Button>
  );
}
