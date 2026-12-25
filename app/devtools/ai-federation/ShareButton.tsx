"use client";

import { Send } from "lucide-react";

import { useOperatorAction } from "@/components/operator/useOperatorAction";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/lib/api/client";
import type { PeerStatus } from "@/lib/federation/bus";
import { useTranslation } from "@/lib/i18n";

export function ShareButton() {
  const { t } = useTranslation();
  const { busy, run } = useOperatorAction();
  const share = () => apiRequest<{ peers: PeerStatus[] }>("/api/federation/status", { method: "POST" });
  return (
    <Button
      icon={<Send className="size-4" aria-hidden />}
      loading={busy === "share"}
      onClick={() => void run("share", share, ({ peers }) => t("operator.federation.shared", { reached: peers.filter(({ reachable }) => reachable).length, total: peers.length }))}
    >
      {t("operator.federation.share")}
    </Button>
  );
}
