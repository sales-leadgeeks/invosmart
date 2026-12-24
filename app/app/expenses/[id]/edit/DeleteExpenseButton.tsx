"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function DeleteExpenseButton({ id, vendor, amount }: { id: string; vendor: string; amount: string }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/expenses/${id}`, { method: "DELETE" });
      notify({ title: t("expenses.deleted"), variant: "success" });
      router.push("/app/expenses");
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <>
      <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        {t("common.delete")}
      </Button>
      <ConfirmActionDialog
        open={open}
        title={t("expenses.deleteTitle")}
        description={t("expenses.deleteDescription", { vendor, amount })}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={() => setOpen(false)}
        onConfirm={() => void remove()}
      />
    </>
  );
}
