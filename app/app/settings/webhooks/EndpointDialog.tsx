"use client";

import { useState } from "react";

import { CheckboxField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { ApiRequestError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import { WEBHOOK_EVENTS, type WebhookEventType } from "@/lib/webhooks/events";
import type { WebhookEndpointView } from "@/lib/webhooks/service";

type EndpointBody = { url: string; description: string | null; events: WebhookEventType[]; enabled: boolean };
type EndpointDialogProps = { endpoint?: WebhookEndpointView; onClose: () => void; onSave: (body: EndpointBody) => Promise<void> };

/** Creates or edits an endpoint. New ones start with every event. */
export function EndpointDialog({ endpoint, onClose, onSave }: EndpointDialogProps) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(endpoint?.url ?? "");
  const [description, setDescription] = useState(endpoint?.description ?? "");
  const [events, setEvents] = useState<WebhookEventType[]>((endpoint?.events as WebhookEventType[] | undefined) ?? [...WEBHOOK_EVENTS]);
  const [enabled, setEnabled] = useState(endpoint?.enabled ?? true);
  const [errors, setErrors] = useState<{ url?: string; events?: string }>({});

  return (
    <FormDialog
      open
      size="md"
      onClose={onClose}
      title={t(endpoint ? "webhooks.edit" : "webhooks.add")}
      submitLabel={t("common.save")}
      onSubmit={async () => {
        const found = {
          ...(/^https?:\/\/.+/i.test(url.trim()) ? {} : { url: t("webhooks.urlInvalid") }),
          ...(events.length > 0 ? {} : { events: t("webhooks.eventsRequired") }),
        };
        setErrors(found);
        if (Object.keys(found).length > 0) return false;
        try {
          await onSave({ url: url.trim(), description: description.trim() || null, events, enabled });
          // The parent decides what to show next: the new secret, or nothing.
          return false;
        } catch (failure) {
          if (failure instanceof ApiRequestError && failure.code === "INVALID_REQUEST") {
            setErrors({ url: t("webhooks.urlInvalid") });
            return false;
          }
          throw failure;
        }
      }}
    >
      <TextField label={t("webhooks.url")} hint={t("webhooks.urlHint")} type="url" inputMode="url" required maxLength={2000} value={url} error={errors.url} onChange={(event) => setUrl(event.target.value)} />
      <TextField label={t("webhooks.note")} optionalLabel={t("common.optional")} maxLength={200} value={description} onChange={(event) => setDescription(event.target.value)} />
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("webhooks.events")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {WEBHOOK_EVENTS.map((event) => (
            <CheckboxField
              key={event}
              label={<code className="text-sm">{event}</code>}
              checked={events.includes(event)}
              onChange={({ target }) => setEvents(target.checked ? [...events, event] : events.filter((entry) => entry !== event))}
            />
          ))}
        </div>
        {errors.events ? <p className="mt-2 text-xs font-medium text-danger">{errors.events}</p> : null}
      </fieldset>
      <CheckboxField label={t("webhooks.enabled")} checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
    </FormDialog>
  );
}
