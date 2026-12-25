"use client";

import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";

import { DocumentForm } from "@/components/documents/DocumentForm";
import { Button } from "@/components/ui/Button";
import { CheckboxField, SelectField, TextField } from "@/components/ui/Field";
import { Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { useOpenPage } from "@/hooks/useOpenPage";
import { ApiRequestError, apiRequest, describeError } from "@/lib/api/client";
import { parseCalendarDate, toInstant } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import { FREQUENCIES, RECURRENCES, upcoming, type Frequency } from "@/lib/recurring/schedule";

export type RecurringSettings = { frequency: Frequency; startOn: string; endOn: string; dueInDays: string; autoSend: boolean };

type RecurringEditorProps = Pick<ComponentProps<typeof DocumentForm>, "initial" | "workspaceTaxes"> & {
  id?: string;
  settings: RecurringSettings;
  /** Invoices already made; the preview continues after them unless the schedule changes. */
  position?: number;
  emailConfigured: boolean;
};

export function RecurringEditor({ id, initial, workspaceTaxes, settings: initialSettings, position = 0, emailConfigured }: RecurringEditorProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const openPage = useOpenPage();
  const [settings, setSettings] = useState(initialSettings);
  const [errors, setErrors] = useState<Partial<Record<keyof RecurringSettings, string>>>({});

  const restarted = settings.startOn !== initialSettings.startOn || settings.frequency !== initialSettings.frequency;
  const next = parseCalendarDate(settings.startOn)
    ? upcoming({ ...RECURRENCES[settings.frequency], startOn: settings.startOn, endOn: settings.endOn || null }, restarted ? 0 : position, 4)
    : [];

  const validate = () => {
    const found = {
      ...(parseCalendarDate(settings.startOn) ? {} : { startOn: t("recurring.startRequired") }),
      ...(settings.endOn && settings.endOn < settings.startOn ? { endOn: t("recurring.endBeforeStart") } : {}),
      ...(settings.dueInDays && !/^\d{1,3}$/.test(settings.dueInDays) ? { dueInDays: t("recurring.dueInvalid") } : {}),
    };
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  return (
    <DocumentForm
      initial={initial}
      workspaceTaxes={workspaceTaxes}
      cancelHref="/app/invoices/recurring"
      validate={validate}
      onSave={async (payload) => {
        try {
          const schedule = await apiRequest<{ id: string }>(id ? `/api/invoices/recurring/${id}` : "/api/invoices/recurring", {
            method: id ? "PUT" : "POST",
            body: {
              ...payload,
              frequency: settings.frequency,
              startOn: settings.startOn,
              endOn: settings.endOn || null,
              dueInDays: settings.dueInDays ? Number(settings.dueInDays) : null,
              autoSend: settings.autoSend,
            },
          });
          notify({ title: t("recurring.saved"), variant: "success" });
          openPage(`/app/invoices/recurring/${schedule.id}`);
          router.refresh();
        } catch (failure) {
          if (failure instanceof ApiRequestError && failure.field) setErrors({ [failure.field]: describeError(failure, t) });
          throw failure;
        }
      }}
      before={(touch) => {
        const change = (changes: Partial<RecurringSettings>) => {
          setSettings({ ...settings, ...changes });
          touch();
        };
        return (
          <Section>
            <SectionHeader title={t("recurring.schedule")} />
            <SectionBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <SelectField label={t("recurring.frequency")} value={settings.frequency} onChange={(event) => change({ frequency: event.target.value as Frequency })}>
                {FREQUENCIES.map((frequency) => (
                  <option key={frequency} value={frequency}>
                    {t(`recurring.frequencies.${frequency}`)}
                  </option>
                ))}
              </SelectField>
              <TextField label={t("recurring.startOn")} type="date" required value={settings.startOn} error={errors.startOn} onChange={(event) => change({ startOn: event.target.value })} />
              <TextField
                label={t("recurring.endOn")}
                optionalLabel={t("common.optional")}
                type="date"
                min={settings.startOn}
                value={settings.endOn}
                error={errors.endOn}
                onChange={(event) => change({ endOn: event.target.value })}
              />
              <TextField
                label={t("recurring.dueInDays")}
                optionalLabel={t("common.optional")}
                inputMode="numeric"
                value={settings.dueInDays}
                error={errors.dueInDays}
                onChange={(event) => change({ dueInDays: event.target.value })}
              />
              <div className="sm:col-span-2">
                <CheckboxField
                  label={t("recurring.autoSend")}
                  hint={t(emailConfigured ? "recurring.autoSendHint" : "errors.EMAIL_NOT_CONFIGURED")}
                  disabled={!emailConfigured && !settings.autoSend}
                  checked={settings.autoSend}
                  onChange={(event) => change({ autoSend: event.target.checked })}
                />
                {errors.autoSend ? <p className="mt-1 text-xs font-medium text-danger">{errors.autoSend}</p> : null}
              </div>
              <div className="sm:col-span-2" aria-live="polite">
                <p className="text-sm font-semibold">{t("recurring.next")}</p>
                <p className="mt-1 text-sm text-muted">
                  {next.length > 0 ? next.map((date) => format.date(toInstant(date, format.timeZone))).join(", ") : t("recurring.noNext")}
                </p>
              </div>
            </SectionBody>
          </Section>
        );
      }}
      actions={(busy) => (
        <Button type="submit" value="save" loading={busy !== null}>
          {t("recurring.save")}
        </Button>
      )}
    />
  );
}
