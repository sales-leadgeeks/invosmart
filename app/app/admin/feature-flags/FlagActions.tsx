"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { FlagDialog, type EditableFlag } from "./FlagDialog";

export function FlagActions({ flag }: { flag: EditableFlag }) {
  const { t } = useTranslation();
  const { busy, run } = useOperatorAction();
  const [confirming, setConfirming] = useState(false);
  const path = `/api/admin/feature-flags/${flag.id}`;
  const toggleLabel = t(flag.enabled ? "operator.flags.turnOff" : "operator.flags.turnOn");

  return (
    <div className="mt-2 flex items-center gap-1">
      <Button
        variant="secondary"
        size="sm"
        aria-label={`${toggleLabel}: ${flag.name}`}
        loading={busy === "toggle"}
        onClick={() => void run("toggle", () => apiRequest(path, { method: "PATCH", body: { enabled: !flag.enabled } }), () => t("operator.flags.saved"))}
      >
        {toggleLabel}
      </Button>
      <FlagDialog flag={flag} />
      <Button variant="ghost" size="sm" className="px-2! text-danger!" aria-label={t("operator.flags.deleteTitle", { name: flag.name })} onClick={() => setConfirming(true)}>
        <Trash2 className="size-4" aria-hidden />
      </Button>
      <ConfirmActionDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t("operator.flags.deleteTitle", { name: flag.name })}
        description={t("operator.flags.deleteHint")}
        confirmLabel={t("operator.flags.delete")}
        confirmTone="destructive"
        loading={busy === "delete"}
        onConfirm={() => void run("delete", () => apiRequest(path, { method: "DELETE" }), () => t("operator.flags.deleted"))}
      />
    </div>
  );
}
