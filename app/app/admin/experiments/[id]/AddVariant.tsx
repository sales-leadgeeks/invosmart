"use client";

import type { ExperimentAxis } from "@prisma/client";
import { Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { EMPTY_VARIANT, toContent, VariantFields } from "../VariantFields";

type AddVariantProps = { experimentId: number; axis: ExperimentAxis; canWriteWithAi: boolean };

export function AddVariant({ experimentId, axis, canWriteWithAi }: AddVariantProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const { busy, run } = useOperatorAction();
  const [open, setOpen] = useState(false);
  const [variant, setVariant] = useState(EMPTY_VARIANT);
  const post = (body: unknown) => apiRequest(`/api/opt/experiments/${experimentId}/variants`, { method: "POST", body });

  const submit = async () => {
    await post({ content: toContent(axis, variant) });
    notify({ title: t("operator.experiments.added"), variant: "success" });
    setVariant(EMPTY_VARIANT);
    router.refresh();
  };

  return (
    <>
      {canWriteWithAi ? (
        <Button
          variant="secondary"
          icon={<Sparkles className="size-4" aria-hidden />}
          loading={busy === "write"}
          onClick={() => void run("write", () => post({}), () => t("operator.experiments.added"))}
        >
          {t("operator.experiments.writeWithAi")}
        </Button>
      ) : null}
      <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        {t("operator.experiments.addVariant")}
      </Button>
      <FormDialog open={open} onClose={() => setOpen(false)} title={t("operator.experiments.addVariant")} submitLabel={t("operator.experiments.addVariant")} onSubmit={submit}>
        <VariantFields axis={axis} value={variant} onChange={setVariant} />
      </FormDialog>
    </>
  );
}
