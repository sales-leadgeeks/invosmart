"use client";

import type { ApiKey } from "@prisma/client";
import { Copy, KeyRound, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/Card";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/context/ToastContext";
import { useCopy } from "@/hooks/useCopy";
import { apiRequest, describeError } from "@/lib/api/client";
import type { apiKeyFields } from "@/lib/api-keys";
import { useTranslation } from "@/lib/i18n";

import { ApiKeyDialog } from "./ApiKeyDialog";

type ApiKeyView = Pick<ApiKey, keyof typeof apiKeyFields>;
type Open = { kind: "create" } | { kind: "token"; token: string } | { kind: "revoke"; key: ApiKeyView } | null;

export function ApiKeyManager({ workspaceId, keys }: { workspaceId: string; keys: ApiKeyView[] }) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const copy = useCopy();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  // One moment for the whole visit, so a key does not change state while it is on screen.
  const [now] = useState(() => Date.now());
  const base = `/api/workspaces/${workspaceId}/api-keys`;
  const close = () => setOpen(null);

  const revoke = async (key: ApiKeyView) => {
    setBusy(true);
    try {
      await apiRequest(`${base}/${key.id}`, { method: "DELETE" });
      notify({ title: t("api.revoked"), variant: "success" });
      close();
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const add = (
    <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setOpen({ kind: "create" })}>
      {t("api.create")}
    </Button>
  );

  const state = (key: ApiKeyView) => {
    if (key.revokedAt) return { tone: "neutral", label: t("api.stateRevoked") } as const;
    if (key.expiresAt && new Date(key.expiresAt).getTime() <= now) return { tone: "warning", label: t("api.stateExpired") } as const;
    return { tone: "success", label: t("api.stateActive") } as const;
  };

  return (
    <Card>
      <CardHeader title={t("api.keys")} description={t("api.keysDescription")} actions={keys.length > 0 ? add : undefined} />
      {keys.length === 0 ? (
        <EmptyState icon={<KeyRound aria-hidden />} title={t("api.empty")} description={t("api.emptyDescription")} action={add} />
      ) : (
        <CardBody>
          <ul className="divide-y divide-line">
            {keys.map((key) => {
              const { tone, label } = state(key);
              return (
                <li key={key.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {key.name} <Badge tone={tone}>{label}</Badge>
                    </p>
                    <p className="mt-1 break-words text-sm text-muted">
                      <code>{key.prefix}_…</code> · {(key.scopes as string[]).join(", ")}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {[
                        t("api.createdOn", { date: format.date(new Date(key.createdAt)) }),
                        key.lastUsedAt ? t("api.lastUsed", { date: format.dateTime(new Date(key.lastUsedAt)) }) : t("api.neverUsed"),
                        key.expiresAt ? t("api.expiresOn", { date: format.date(new Date(key.expiresAt)) }) : t("api.noExpiry"),
                      ].join(" · ")}
                    </p>
                  </div>
                  {key.revokedAt ? null : (
                    <Button size="sm" variant="danger" aria-label={t("api.revokeNamed", { name: key.name })} onClick={() => setOpen({ kind: "revoke", key })}>
                      {t("api.revoke")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </CardBody>
      )}

      {open?.kind === "create" ? (
        <ApiKeyDialog
          onClose={close}
          onSave={async (body) => {
            const { token } = await apiRequest<{ token: string }>(base, { method: "POST", body });
            setOpen({ kind: "token", token });
            router.refresh();
          }}
        />
      ) : null}
      {open?.kind === "token" ? (
        <Dialog open onClose={close} title={t("api.tokenTitle")} description={t("api.tokenDescription")} footer={<Button onClick={close}>{t("common.close")}</Button>}>
          <div className="flex flex-col gap-3">
            <code className="block break-all rounded-lg border border-line bg-bg p-3 text-sm">{open.token}</code>
            <Button variant="secondary" icon={<Copy className="size-4" aria-hidden />} onClick={() => void copy(open.token)}>
              {t("common.copy")}
            </Button>
          </div>
        </Dialog>
      ) : null}
      <ConfirmActionDialog
        open={open?.kind === "revoke"}
        title={t("api.revokeTitle")}
        description={open?.kind === "revoke" ? t("api.revokeDescription", { name: open.key.name }) : ""}
        confirmLabel={t("api.revoke")}
        confirmTone="destructive"
        loading={busy}
        onClose={close}
        onConfirm={() => {
          if (open?.kind === "revoke") void revoke(open.key);
        }}
      />
    </Card>
  );
}
