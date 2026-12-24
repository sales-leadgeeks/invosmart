"use client";

import { Copy, History, KeyRound, Pencil, Plus, Send, Trash2, Webhook } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Badge, Card, CardBody, EmptyState, Notice } from "@/components/ui/Card";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/context/ToastContext";
import { useCopy } from "@/hooks/useCopy";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import type { WebhookEndpointView } from "@/lib/webhooks/service";

import { DeliveryLog } from "./DeliveryLog";
import { EndpointDialog } from "./EndpointDialog";

type WebhookManagerProps = { workspaceId: string; endpoints: WebhookEndpointView[] };
type Open = { kind: "create" } | { kind: "edit" | "rotate" | "delete" | "log"; endpoint: WebhookEndpointView } | { kind: "secret"; secret: string } | null;

export function WebhookManager({ workspaceId, endpoints }: WebhookManagerProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const copy = useCopy();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/workspaces/${workspaceId}/webhooks`;
  const close = () => setOpen(null);

  const run = async (action: () => Promise<Open>, message?: string) => {
    setBusy(true);
    try {
      const next = await action();
      if (message) notify({ title: message, variant: "success" });
      setOpen(next);
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const add = (
    <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setOpen({ kind: "create" })}>
      {t("webhooks.add")}
    </Button>
  );

  return (
    <>
      {endpoints.length === 0 ? (
        <Card>
          <EmptyState icon={<Webhook aria-hidden />} title={t("webhooks.empty")} description={t("webhooks.emptyDescription")} action={add} />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex justify-end">{add}</div>
          {endpoints.map((endpoint) => (
            <Card key={endpoint.id}>
              <CardBody className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="break-all text-base font-medium">{endpoint.url}</h2>
                    {endpoint.description ? <p className="text-sm text-muted">{endpoint.description}</p> : null}
                  </div>
                  <Badge tone={endpoint.enabled ? "success" : endpoint.disabledReason ? "danger" : "neutral"}>{t(endpoint.enabled ? "webhooks.on" : "webhooks.off")}</Badge>
                </div>
                {endpoint.disabledReason ? (
                  <Notice tone="danger">{t(endpoint.disabledReason === "gone" ? "webhooks.disabledGone" : "webhooks.disabledFailing")}</Notice>
                ) : null}
                <p className="text-sm text-muted">
                  {(endpoint.events as string[]).join(", ")}
                  <span className="mt-1 block">
                    {endpoint.lastSuccessAt ? t("webhooks.lastSuccess", { date: format.dateTime(new Date(endpoint.lastSuccessAt)) }) : t("webhooks.noSuccess")}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" icon={<History className="size-4" aria-hidden />} onClick={() => setOpen({ kind: "log", endpoint })}>
                    {t("webhooks.deliveries")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!endpoint.enabled || busy}
                    icon={<Send className="size-4" aria-hidden />}
                    onClick={() =>
                      void run(async () => {
                        await apiRequest(`${base}/${endpoint.id}/test`, { method: "POST" });
                        return { kind: "log", endpoint };
                      }, t("webhooks.testQueued"))
                    }
                  >
                    {t("webhooks.sendTest")}
                  </Button>
                  <Button size="sm" variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setOpen({ kind: "edit", endpoint })}>
                    {t("common.edit")}
                  </Button>
                  <Button size="sm" variant="secondary" icon={<KeyRound className="size-4" aria-hidden />} onClick={() => setOpen({ kind: "rotate", endpoint })}>
                    {t("webhooks.rotate")}
                  </Button>
                  <Button size="sm" variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setOpen({ kind: "delete", endpoint })}>
                    {t("common.delete")}
                  </Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {open?.kind === "create" || open?.kind === "edit" ? (
        <EndpointDialog
          endpoint={open.kind === "edit" ? open.endpoint : undefined}
          onClose={close}
          onSave={async (body) => {
            if (open.kind === "edit") {
              await apiRequest(`${base}/${open.endpoint.id}`, { method: "PUT", body });
              close();
            } else {
              const { secret } = await apiRequest<{ secret: string }>(base, { method: "POST", body });
              setOpen({ kind: "secret", secret });
            }
            notify({ title: t("webhooks.saved"), variant: "success" });
            router.refresh();
          }}
        />
      ) : null}
      {open?.kind === "log" ? <DeliveryLog path={`${base}/${open.endpoint.id}/deliveries`} canRetry={open.endpoint.enabled} onClose={() => { close(); router.refresh(); }} /> : null}
      {open?.kind === "secret" ? (
        <Dialog
          open
          onClose={close}
          title={t("webhooks.secretTitle")}
          description={t("webhooks.secretDescription")}
          footer={<Button onClick={close}>{t("common.close")}</Button>}
        >
          <div className="flex flex-col gap-3">
            <code className="block break-all rounded-lg border border-line bg-bg p-3 text-sm">{open.secret}</code>
            <Button variant="secondary" icon={<Copy className="size-4" aria-hidden />} onClick={() => void copy(open.secret)}>
              {t("common.copy")}
            </Button>
          </div>
        </Dialog>
      ) : null}
      <ConfirmActionDialog
        open={open?.kind === "rotate"}
        title={t("webhooks.rotateTitle")}
        description={t("webhooks.rotateDescription")}
        confirmLabel={t("webhooks.rotate")}
        loading={busy}
        onClose={close}
        onConfirm={() => {
          if (open?.kind !== "rotate") return;
          void run(async () => ({ kind: "secret", secret: (await apiRequest<{ secret: string }>(`${base}/${open.endpoint.id}/secret`, { method: "POST" })).secret }));
        }}
      />
      <ConfirmActionDialog
        open={open?.kind === "delete"}
        title={t("webhooks.deleteTitle")}
        description={t("webhooks.deleteDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={close}
        onConfirm={() => {
          if (open?.kind !== "delete") return;
          void run(async () => {
            await apiRequest(`${base}/${open.endpoint.id}`, { method: "DELETE" });
            return null;
          }, t("webhooks.deleted"));
        }}
      />
    </>
  );
}
