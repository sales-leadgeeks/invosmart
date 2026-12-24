"use client";

import { useState } from "react";

import { useSwitchWorkspace } from "@/components/layout/useSwitchWorkspace";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type Joined = { organizationId: string; organization: { name: string } };

export function JoinButton({ token }: { token: string }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const switchTo = useSwitchWorkspace();
  const [busy, setBusy] = useState(false);

  const join = async () => {
    setBusy(true);
    try {
      const joined = await apiRequest<Joined>(`/api/workspace-invitations/${encodeURIComponent(token)}/accept`, { method: "POST" });
      notify({ title: t("team.joined", { name: joined.organization.name }), variant: "success" });
      await switchTo(joined.organizationId);
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button loading={busy} onClick={() => void join()}>
      {t("team.join")}
    </Button>
  );
}
