"use client";

import { useState } from "react";

import { useSwitchWorkspace } from "@/components/layout/useSwitchWorkspace";
import { Button } from "@/components/ui/Button";
import { useTranslation } from "@/lib/i18n";

export function WorkspaceSwitchButton({ organizationId, name }: { organizationId: string; name: string }) {
  const { t } = useTranslation();
  const switchTo = useSwitchWorkspace();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      loading={busy}
      aria-label={t("team.openNamed", { name })}
      onClick={async () => {
        setBusy(true);
        await switchTo(organizationId);
        setBusy(false);
      }}
    >
      {t("team.open")}
    </Button>
  );
}
