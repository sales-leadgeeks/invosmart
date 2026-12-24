"use client";

import { Pause, Play, RotateCw } from "lucide-react";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

const DONE = { pause: "operator.autonomy.pausedDone", resume: "operator.autonomy.resumedDone", run: "operator.autonomy.ranDone" } as const;

export function LoopControls({ paused }: { paused: boolean }) {
  const { t } = useTranslation();
  const { busy, run } = useOperatorAction();
  const send = (action: keyof typeof DONE) => run(action, () => apiRequest("/api/devtools/autonomy", { method: "POST", body: { action } }), () => t(DONE[action]));
  if (paused) {
    return (
      <Button icon={<Play className="size-4" aria-hidden />} loading={busy === "resume"} onClick={() => void send("resume")}>
        {t("operator.autonomy.resume")}
      </Button>
    );
  }
  return (
    <>
      <Button variant="secondary" icon={<Pause className="size-4" aria-hidden />} loading={busy === "pause"} disabled={busy !== null} onClick={() => void send("pause")}>
        {t("operator.autonomy.pause")}
      </Button>
      <Button icon={<RotateCw className="size-4" aria-hidden />} loading={busy === "run"} disabled={busy !== null} onClick={() => void send("run")}>
        {t("operator.autonomy.run")}
      </Button>
    </>
  );
}
