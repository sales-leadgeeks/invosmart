"use client";

import { ExternalLink, Link2, RotateCcw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { useToast } from "@/context/ToastContext";
import { useCopy } from "@/hooks/useCopy";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** The client's own page: share its link, look at it, or end the links that are out. */
export function PortalCard({ clientId, initialUrl }: { clientId: string; initialUrl: string }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const copy = useCopy();
  const [url, setUrl] = useState(initialUrl);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const reset = async () => {
    setBusy(true);
    try {
      setUrl((await apiRequest<{ url: string }>(`/api/clients/${clientId}/portal`, { method: "POST" })).url);
      notify({ title: t("portal.resetDone"), variant: "success" });
      setConfirming(false);
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title={t("portal.title")} />
      <CardBody className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t("portal.description")}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={<Link2 className="size-4" aria-hidden />} onClick={() => void copy(url)}>
            {t("share.copyLink")}
          </Button>
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium hover:bg-raised">
            <ExternalLink className="size-4" aria-hidden />
            {t("portal.open")}
          </a>
          <Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => setConfirming(true)}>
            {t("portal.reset")}
          </Button>
        </div>
      </CardBody>
      <ConfirmActionDialog
        open={confirming}
        title={t("portal.resetTitle")}
        description={t("portal.resetDescription")}
        confirmLabel={t("portal.reset")}
        loading={busy}
        onClose={() => setConfirming(false)}
        onConfirm={() => void reset()}
      />
    </Card>
  );
}
