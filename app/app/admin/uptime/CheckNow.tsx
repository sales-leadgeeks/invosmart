"use client";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function CheckNow() {
  const { t } = useTranslation();
  const { busy, run } = useOperatorAction();
  const check = () => apiRequest<{ checked: number; down: number }>("/api/admin/uptime", { method: "POST" });
  return (
    <Button
      loading={busy === "check"}
      onClick={() => void run("check", check, ({ checked, down }) => t("operator.uptime.checked", { checked, down }))}
    >
      {t("operator.uptime.check")}
    </Button>
  );
}
