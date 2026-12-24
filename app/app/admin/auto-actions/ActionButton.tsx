"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** Reverts an applied action, or applies a reverted one again. */
export function ActionButton({ id, status }: { id: number; status: "applied" | "reverted" }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const revert = status === "applied";

  const submit = async () => {
    await apiRequest(`/api/opt/auto-actions/${id}`, { method: "PATCH", body: { status: revert ? "reverted" : "applied", reason } });
    notify({ title: t(revert ? "operator.actions.revertedDone" : "operator.actions.reappliedDone"), variant: "success" });
    setReason("");
    router.refresh();
  };

  return (
    <>
      <Button variant="secondary" size="sm" className="mt-2" onClick={() => setOpen(true)}>
        {t(revert ? "operator.actions.revert" : "operator.actions.reapply")}
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t(revert ? "operator.actions.revertTitle" : "operator.actions.reapplyTitle")}
        description={t(revert ? "operator.actions.revertHint" : "operator.actions.reapplyHint")}
        submitLabel={t(revert ? "operator.actions.revert" : "operator.actions.reapply")}
        onSubmit={submit}
      >
        <TextField
          label={t("operator.actions.reason")}
          optionalLabel={t("common.optional")}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormDialog>
    </>
  );
}
