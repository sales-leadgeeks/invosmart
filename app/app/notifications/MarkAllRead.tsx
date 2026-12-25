"use client";

import { CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function MarkAllRead() {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/notifications", { method: "PATCH", body: { all: true } });
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="secondary" loading={busy} icon={<CheckCheck className="size-4" aria-hidden />} onClick={() => void run()}>
      {t("notifications.markAllRead")}
    </Button>
  );
}
