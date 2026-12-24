"use client";

import type { ExperimentAxis } from "@prisma/client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { EMPTY_VARIANT, toContent, VariantFields } from "./VariantFields";

const AXES = ["HOOK", "CAPTION", "CTA", "SCHEDULE"] as const satisfies readonly ExperimentAxis[];

export function NewExperiment() {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [contentId, setContentId] = useState("");
  const [axis, setAxis] = useState<ExperimentAxis>("HOOK");
  const [variant, setVariant] = useState(EMPTY_VARIANT);

  const submit = async () => {
    const { id } = await apiRequest<{ id: number }>("/api/opt/experiments", { method: "POST", body: { contentId: Number(contentId), axis, content: toContent(axis, variant) } });
    notify({ title: t("operator.experiments.started"), variant: "success" });
    router.push(`/app/admin/experiments/${id}`);
  };

  return (
    <>
      <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        {t("operator.experiments.new")}
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("operator.experiments.new")}
        description={t("operator.experiments.newHint")}
        submitLabel={t("operator.experiments.start")}
        onSubmit={submit}
      >
        <TextField
          label={t("operator.experiments.contentNumber")}
          hint={t("operator.experiments.contentHint")}
          type="number"
          inputMode="numeric"
          min={1}
          max={2_147_483_647}
          required
          value={contentId}
          onChange={(event) => setContentId(event.target.value)}
        />
        <SelectField label={t("operator.experiments.compares")} value={axis} onChange={(event) => setAxis(event.target.value as ExperimentAxis)}>
          {AXES.map((name) => (
            <option key={name} value={name}>
              {t(`operator.experiments.axis.${name}`)}
            </option>
          ))}
        </SelectField>
        <VariantFields axis={axis} value={variant} onChange={setVariant} />
      </FormDialog>
    </>
  );
}
