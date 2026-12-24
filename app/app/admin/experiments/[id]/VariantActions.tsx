"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

const EMPTY = { impressions: "", clicks: "", conversions: "", seconds: "" };
const FIELDS = ["impressions", "clicks", "conversions", "seconds"] as const;
const LABELS = {
  impressions: "operator.experiments.views",
  clicks: "operator.experiments.clicks",
  conversions: "operator.experiments.conversions",
  seconds: "operator.experiments.dwellTotal",
} as const;

type VariantActionsProps = { experimentId: number; variantId: number; name: string; open: boolean; isWinner: boolean };

export function VariantActions({ experimentId, variantId, name, open, isWinner }: VariantActionsProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const { busy, run } = useOperatorAction();
  const [dialog, setDialog] = useState<"results" | "winner" | null>(null);
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const saveResults = async () => {
    const [impressions, clicks, conversions, seconds] = FIELDS.map((field) => Number(values[field] || 0));
    if (clicks > impressions || conversions > impressions) {
      setError(t("operator.experiments.tooMany"));
      return false;
    }
    setError(null);
    await apiRequest(`/api/opt/variants/${variantId}/results`, { method: "POST", body: { impressions, clicks, conversions, dwellMs: seconds * 1_000 } });
    notify({ title: t("operator.experiments.recorded"), variant: "success" });
    setValues(EMPTY);
    router.refresh();
    return true;
  };

  const choose = async () => {
    const chosen = await run(
      "winner",
      () => apiRequest(`/api/opt/experiments/${experimentId}/winner`, { method: "POST", body: { variantId } }),
      () => t("operator.experiments.chosen"),
    );
    if (chosen) setDialog(null);
  };

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {open ? (
        <Button variant="secondary" size="sm" aria-label={`${t("operator.experiments.record")}: ${name}`} onClick={() => setDialog("results")}>
          {t("operator.experiments.record")}
        </Button>
      ) : null}
      {isWinner ? null : (
        <Button variant="ghost" size="sm" aria-label={`${t("operator.experiments.choose")}: ${name}`} onClick={() => setDialog("winner")}>
          {t("operator.experiments.choose")}
        </Button>
      )}
      <FormDialog
        open={dialog === "results"}
        onClose={() => setDialog(null)}
        title={t("operator.experiments.recordFor", { name })}
        description={t("operator.experiments.recordHint")}
        submitLabel={t("operator.experiments.save")}
        onSubmit={saveResults}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <TextField
              key={field}
              label={t(LABELS[field])}
              type="number"
              inputMode="numeric"
              min={0}
              max={field === "seconds" ? 1_000_000 : 1_000_000_000}
              step={1}
              required={field === "impressions"}
              optionalLabel={field === "impressions" ? undefined : t("common.optional")}
              error={field === "impressions" ? error : null}
              value={values[field]}
              onChange={(event) => setValues({ ...values, [field]: event.target.value })}
            />
          ))}
        </div>
      </FormDialog>
      <ConfirmActionDialog
        open={dialog === "winner"}
        onClose={() => setDialog(null)}
        title={t("operator.experiments.chooseTitle", { name })}
        description={t("operator.experiments.chooseHint")}
        confirmLabel={t("operator.experiments.choose")}
        loading={busy === "winner"}
        onConfirm={() => void choose()}
      />
    </div>
  );
}
