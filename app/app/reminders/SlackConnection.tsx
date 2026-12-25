"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { TextField } from "@/components/ui/Field";
import { Badge, Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { ApiRequestError, apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type SlackConnectionProps = { workspaceId: string; endpoint: { id: string; enabled: boolean } | null; /** Encryption for the stored address is set up. */ configured: boolean };

/** The team's Slack channel for reminders. The address is a secret and never shown again. */
export function SlackConnection({ workspaceId, endpoint, configured }: SlackConnectionProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const path = `/api/workspaces/${workspaceId}/notifications`;

  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      notify({ title: message, variant: "success" });
      setUrl("");
      setRemoving(false);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiRequestError && failure.status === 400 ? t("slack.invalidUrl") : describeError(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section sunk>
      <SectionHeader title="Slack" actions={endpoint ? <Badge tone="success">{t("slack.connected")}</Badge> : null} />
      <SectionBody>
        {!configured ? (
          <Notice tone="warning">{t("errors.ENCRYPTION_NOT_CONFIGURED")}</Notice>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => apiRequest(path, { method: "POST", body: { type: "SLACK", webhookUrl: url.trim() } }), t("slack.saved"));
            }}
          >
            <TextField
              label={t("slack.webhookUrl")}
              hint={t("slack.webhookHint")}
              type="url"
              required
              autoComplete="off"
              placeholder="https://hooks.slack.com/services/…"
              value={url}
              error={error}
              onChange={(event) => setUrl(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" variant="secondary" loading={busy && !removing}>
                {t(endpoint ? "slack.replace" : "slack.connect")}
              </Button>
              {endpoint ? (
                <Button size="sm" variant="danger" onClick={() => setRemoving(true)}>
                  {t("slack.disconnect")}
                </Button>
              ) : null}
            </div>
          </form>
        )}
      </SectionBody>
      <ConfirmActionDialog
        open={removing}
        title={t("slack.disconnectTitle")}
        description={t("slack.disconnectDescription")}
        confirmLabel={t("slack.disconnect")}
        confirmTone="destructive"
        loading={busy}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          if (endpoint) void run(() => apiRequest(`${path}/${endpoint.id}`, { method: "DELETE" }), t("slack.disconnected"));
        }}
      />
    </Section>
  );
}
