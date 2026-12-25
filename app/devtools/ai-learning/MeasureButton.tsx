"use client";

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
      loading={busy === "measure"}
      onClick={() => void run("measure", measure, ({ evaluated, withdrawn }) => t("operator.results.measured", { evaluated, withdrawn }))}
    >
      {t("operator.results.measure")}
    </Button>
  );
}
