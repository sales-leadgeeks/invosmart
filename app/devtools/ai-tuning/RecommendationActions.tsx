"use client";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type RecommendationActionsProps = { id: string; route: string; open: boolean; blocked: boolean; canExplain: boolean };

export function RecommendationActions({ id, route, open, blocked, canExplain }: RecommendationActionsProps) {
  const { t } = useTranslation();
  const { busy, run } = useOperatorAction();
  if (!open && !canExplain) return null;

  const decide = (status: "APPLIED" | "REJECTED") =>
    run(
      status,
      () => apiRequest(`/api/devtools/recommendations/${id}`, { method: "PATCH", body: { status } }),
      () => t(status === "APPLIED" ? "operator.recommendations.markedDone" : "operator.recommendations.dismissed"),
    );
  const explain = () => run("explain", () => apiRequest("/api/ai/explain", { method: "POST", body: { recommendationId: id } }), () => t("operator.recommendations.explained"));

  return (
    <div role="group" aria-label={route} className="flex flex-wrap gap-2">
      {open && !blocked ? (
        <Button size="sm" loading={busy === "APPLIED"} disabled={busy !== null} onClick={() => void decide("APPLIED")}>
          {t("operator.recommendations.done")}
        </Button>
      ) : null}
      {open ? (
        <Button size="sm" variant="secondary" loading={busy === "REJECTED"} disabled={busy !== null} onClick={() => void decide("REJECTED")}>
          {t("operator.recommendations.dismiss")}
        </Button>
      ) : null}
      {canExplain ? (
        <Button size="sm" variant="secondary" loading={busy === "explain"} disabled={busy !== null} onClick={() => void explain()}>
          {t("operator.recommendations.explain")}
        </Button>
      ) : null}
    </div>
  );
}
