"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { CurrencyOptions } from "@/components/ui/CurrencyOptions";
import { SelectField, TextField } from "@/components/ui/Field";
import { Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import type { WorkspaceSettings } from "@/lib/workspace-settings";

export function GeneralSettings({ settings, timeZones }: { settings: WorkspaceSettings; timeZones: string[] }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [form, setForm] = useState({
    name: settings.name,
    defaultCurrency: settings.defaultCurrency,
    timeZone: settings.timeZone,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/workspaces/${settings.id}`, { method: "PATCH", body: { ...form, name: form.name.trim() } });
      notify({ title: t("workspaceSettings.saved"), variant: "success" });
      router.refresh();
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section>
      <SectionHeader title={t("workspaceSettings.general")} />
      <SectionBody>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <TextField
            label={t("workspaceSettings.name")}
            required
            maxLength={120}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <SelectField
            label={t("workspaceSettings.currency")}
            hint={t("workspaceSettings.currencyHint")}
            value={form.defaultCurrency}
            onChange={(event) => setForm({ ...form, defaultCurrency: event.target.value })}
          >
            <CurrencyOptions current={settings.defaultCurrency} />
          </SelectField>
          <SelectField
            label={t("workspaceSettings.timeZone")}
            hint={t("workspaceSettings.timeZoneHint")}
            value={form.timeZone}
            onChange={(event) => setForm({ ...form, timeZone: event.target.value })}
          >
            {(timeZones.includes(form.timeZone) ? timeZones : [form.timeZone, ...timeZones]).map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </SelectField>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button type="submit" loading={saving} className="self-start">
            {t("common.save")}
          </Button>
        </form>
      </SectionBody>
    </Section>
  );
}
