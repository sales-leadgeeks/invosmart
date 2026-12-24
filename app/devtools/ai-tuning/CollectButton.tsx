"use client";

import { Search } from "lucide-react";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function CollectButton() {
  const { t } = useTranslation();
  const { busy, run } = useOperatorAction();
  const collect = () => apiRequest<{ created: number }>("/api/devtools/recommendations", { method: "POST" });
  return (
    <Button
      icon={<Search className="size-4" aria-hidden />}
      loading={busy === "collect"}
      onClick={() => void run("collect", collect, ({ created }) => t("operator.recommendations.collected", { count: created }))}
    >
      {t("operator.recommendations.collect")}
    </Button>
  );
}
