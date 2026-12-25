"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { useToast } from "@/context/ToastContext";
import { useOpenPage } from "@/hooks/useOpenPage";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function TemplateRowActions({ template }: { template: { id: string; name: string } }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const openPage = useOpenPage();
  const [busy, setBusy] = useState<"use" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const path = `/api/invoices/templates/${template.id}`;

  const run = async (kind: "use" | "delete", action: () => Promise<void>) => {
    setBusy(kind);
    try {
      await action();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex justify-end gap-1">
      <Button
        size="sm"
        variant="secondary"
        loading={busy === "use"}
        aria-label={t("templates.useNamed", { name: template.name })}
        onClick={() =>
          void run("use", async () => {
            const invoice = await apiRequest<{ id: string }>(`${path}/instantiate`, { method: "POST", body: {} });
            openPage(`/app/invoices/${invoice.id}/edit`);
          })
        }
      >
        {t("templates.use")}
      </Button>
      <Button size="sm" variant="ghost" className="px-2!" aria-label={t("templates.deleteNamed", { name: template.name })} onClick={() => setConfirming(true)}>
        <Trash2 className="size-4" aria-hidden />
      </Button>
      <ConfirmActionDialog
        open={confirming}
        title={t("templates.deleteNamed", { name: template.name })}
        description={t("templates.deleteDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy === "delete"}
        onClose={() => setConfirming(false)}
        onConfirm={() =>
          void run("delete", async () => {
            await apiRequest(path, { method: "DELETE" });
            setConfirming(false);
            notify({ title: t("templates.deleted"), variant: "success" });
            router.refresh();
          })
        }
      />
    </div>
  );
}
