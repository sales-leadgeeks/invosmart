"use client";

import type { RecurringStatus } from "@prisma/client";
import { Pause, Pencil, Play, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function RecurringActions({ id, status }: { id: string; status: RecurringStatus }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const path = `/api/invoices/recurring/${id}`;

  const run = async (action: () => Promise<unknown>, message: string, after: () => void) => {
    setBusy(true);
    try {
      await action();
      notify({ title: message, variant: "success" });
      after();
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };
  const setStatus = (next: "ACTIVE" | "PAUSED") =>
    void run(() => apiRequest(`${path}/status`, { method: "PATCH", body: { status: next } }), t(next === "PAUSED" ? "recurring.paused" : "recurring.resumed"), () => undefined);

  return (
    <>
      {status === "ACTIVE" ? (
        <Button variant="secondary" loading={busy && !deleting} icon={<Pause className="size-4" aria-hidden />} onClick={() => setStatus("PAUSED")}>
          {t("recurring.pause")}
        </Button>
      ) : null}
      {status === "PAUSED" ? (
        <Button loading={busy && !deleting} icon={<Play className="size-4" aria-hidden />} onClick={() => setStatus("ACTIVE")}>
          {t("recurring.resume")}
        </Button>
      ) : null}
      <ButtonLink href={`/app/invoices/recurring/${id}/edit`} variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>
        {t("common.edit")}
      </ButtonLink>
      <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleting(true)}>
        {t("common.delete")}
      </Button>
      <ConfirmActionDialog
        open={deleting}
        title={t("recurring.deleteTitle")}
        description={t("recurring.deleteDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={() => setDeleting(false)}
        onConfirm={() => void run(() => apiRequest(path, { method: "DELETE" }), t("recurring.deleted"), () => router.push("/app/invoices/recurring"))}
      />
    </>
  );
}
