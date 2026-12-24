"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function TemplateRowActions({ template }: { template: { id: string; name: string } }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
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
            router.push(`/app/invoices/${invoice.id}/edit`);
          })
        }
      >
        {t("templates.use")}
      </Button>
      <ButtonLink size="sm" variant="ghost" href={`/app/invoices/templates/${template.id}`} aria-label={t("templates.editNamed", { name: template.name })}>
        {t("common.edit")}
      </ButtonLink>
      <Button size="sm" variant="ghost" className="text-danger" aria-label={t("templates.deleteNamed", { name: template.name })} onClick={() => setConfirming(true)}>
        {t("common.delete")}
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
