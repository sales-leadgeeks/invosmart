"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { ApiRequestError, apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import type { WorkspaceSettings } from "@/lib/workspace-settings";

/** What clients see about the business on every document. */
export function IdentitySettings({ settings }: { settings: WorkspaceSettings }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [form, setForm] = useState({
    address: settings.address ?? "",
    taxId: settings.taxId ?? "",
    email: settings.email ?? "",
    phone: settings.phone ?? "",
    paymentInstructions: settings.paymentInstructions ?? "",
    documentLocale: settings.documentLocale,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { documentLocale, ...texts } = form;
      const body = { documentLocale, ...Object.fromEntries(Object.entries(texts).map(([key, value]) => [key, value.trim() || null])) };
      await apiRequest(`/api/workspaces/${settings.id}`, { method: "PATCH", body });
      notify({ title: t("workspaceSettings.saved"), variant: "success" });
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiRequestError && failure.code === "INVALID_REQUEST" ? t("workspaceSettings.identityInvalid") : describeError(failure, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section sunk>
      <SectionHeader title={t("workspaceSettings.identity")} />
      <SectionBody>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <p className="text-sm text-muted sm:col-span-2">{t("workspaceSettings.identityHint")}</p>
          <TextAreaField
            className="sm:col-span-2"
            label={t("workspaceSettings.address")}
            rows={3}
            maxLength={500}
            autoComplete="street-address"
            value={form.address}
            onChange={(event) => change({ address: event.target.value })}
          />
          <TextField label={t("workspaceSettings.email")} type="email" maxLength={320} autoComplete="email" value={form.email} onChange={(event) => change({ email: event.target.value })} />
          <TextField label={t("workspaceSettings.phone")} type="tel" maxLength={40} autoComplete="tel" value={form.phone} onChange={(event) => change({ phone: event.target.value })} />
          <TextField label={t("workspaceSettings.taxId")} maxLength={40} value={form.taxId} onChange={(event) => change({ taxId: event.target.value })} />
          <SelectField
            label={t("workspaceSettings.documentLocale")}
            hint={t("workspaceSettings.documentLocaleHint")}
            value={form.documentLocale}
            onChange={(event) => change({ documentLocale: event.target.value })}
          >
            {(["id", "en"] as const).map((locale) => (
              <option key={locale} value={locale}>
                {t(`settings.language.${locale}`)}
              </option>
            ))}
          </SelectField>
          <TextAreaField
            className="sm:col-span-2"
            label={t("workspaceSettings.howToPay")}
            hint={t("workspaceSettings.howToPayHint")}
            rows={3}
            maxLength={500}
            value={form.paymentInstructions}
            onChange={(event) => change({ paymentInstructions: event.target.value })}
          />
          {error ? (
            <Notice tone="danger" className="sm:col-span-2">
              {error}
            </Notice>
          ) : null}
          <Button type="submit" variant="secondary" loading={saving} className="justify-self-start sm:col-span-2">
            {t("workspaceSettings.saveIdentity")}
          </Button>
        </form>
      </SectionBody>
    </Section>
  );
}
