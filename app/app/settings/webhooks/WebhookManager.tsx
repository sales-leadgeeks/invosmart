"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Leaves } from "@/components/motion/Leaves";
import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, Notice, PageHeader, Section, SectionBody } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { useCopy } from "@/hooks/useCopy";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation, type MessageKey } from "@/lib/i18n";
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
    <Button onClick={() => setOpen({ kind: "create" })}>
      {t("webhooks.add")}
    </Button>
  );

  return (
    <>
      <PageHeader title={t("webhooks.title")} description={t("webhooks.description")} actions={endpoints.length > 0 ? add : null} />
      {endpoints.length === 0 ? (
        <Section>
          <EmptyState title={t("webhooks.empty")} description={t("webhooks.emptyDescription")} action={add} />
        </Section>
      ) : (
        <div className="flex flex-col gap-10">
          {endpoints.map((endpoint) => (
            <Section key={endpoint.id}>
              <SectionBody className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="break-all text-base font-medium">{endpoint.url}</h2>
                    {endpoint.description ? <p className="text-sm text-muted">{endpoint.description}</p> : null}
                  </div>
                  <Badge tone={endpoint.enabled ? "success" : endpoint.disabledReason ? "danger" : "neutral"}>{t(endpoint.enabled ? "webhooks.on" : "webhooks.off")}</Badge>
                </div>
                {endpoint.disabledReason ? (
                  <Notice tone="danger">{t(`webhooks.disabled.${endpoint.disabledReason}` as MessageKey)}</Notice>
                ) : null}
                <p className="text-sm text-muted">
                  {(endpoint.events as string[]).join(", ")}
                  <span className="mt-1 block">
                    {endpoint.lastSuccessAt ? t("webhooks.lastSuccess", { date: format.dateTime(new Date(endpoint.lastSuccessAt)) }) : t("webhooks.noSuccess")}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: "log", endpoint })}>
                    {t("webhooks.deliveries")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!endpoint.enabled || busy}
                    onClick={() =>
                      void run(async () => {
                        await apiRequest(`${base}/${endpoint.id}/test`, { method: "POST" });
                        return { kind: "log", endpoint };
                      }, t("webhooks.testQueued"))
                    }
                  >
                    {t("webhooks.sendTest")}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: "edit", endpoint })}>
                    {t("common.edit")}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: "rotate", endpoint })}>
                    {t("webhooks.rotate")}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setOpen({ kind: "delete", endpoint })}>
                    {t("common.delete")}
                  </Button>
                </div>
              </SectionBody>
            </Section>
          ))}
        </div>
      )}

      <Leaves>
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
      </Leaves>
      <Leaves>
        {open?.kind === "log" ? <DeliveryLog path={`${base}/${open.endpoint.id}/deliveries`} canRetry={open.endpoint.enabled} onClose={() => { close(); router.refresh(); }} /> : null}
      </Leaves>
      <Leaves>
        {open?.kind === "secret" ? (
          <Dialog
            open
            onClose={close}
            title={t("webhooks.secretTitle")}
            description={t("webhooks.secretDescription")}
            footer={<Button onClick={close}>{t("common.close")}</Button>}
          >
            <div className="flex flex-col gap-3">
              <code className="block break-all border border-line bg-bg p-3 text-sm">{open.secret}</code>
              <Button variant="secondary" onClick={() => void copy(open.secret)}>
                {t("common.copy")}
              </Button>
            </div>
          </Dialog>
        ) : null}
      </Leaves>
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
