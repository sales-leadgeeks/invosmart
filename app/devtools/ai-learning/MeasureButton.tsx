"use client";

import { Timer } from "lucide-react";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function MeasureButton() {
  const { t } = useTranslation();
  const { busy, run } = useOperatorAction();
  const measure = () => apiRequest<{ evaluated: number; withdrawn: number }>("/api/devtools/learning", { method: "POST" });
  return (
    <Button
      icon={<Timer className="size-4" aria-hidden />}
      loading={busy === "measure"}
      onClick={() => void run("measure", measure, ({ evaluated, withdrawn }) => t("operator.results.measured", { evaluated, withdrawn }))}
    >
      {t("operator.results.measure")}
    </Button>
  );
}
