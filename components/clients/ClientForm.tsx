"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { CurrencyOptions } from "@/components/ui/CurrencyOptions";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { useHydrated } from "@/hooks/useHydrated";
import { useOpenPage } from "@/hooks/useOpenPage";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { ApiRequestError, apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

const TEXT_FIELDS = ["name", "company", "email", "phone", "taxId", "address", "notes"] as const;
type ClientDraft = Record<(typeof TEXT_FIELDS)[number], string> & { currency: string; documentLocale: string };

export type ClientFormInitial = { [Field in keyof ClientDraft]?: string | null } & { id?: string; currency: string };

type FieldErrors = Partial<Record<keyof ClientDraft, string>>;

export function ClientForm({ initial }: { initial: ClientFormInitial }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const openPage = useOpenPage();
  const hydrated = useHydrated();
  const [draft, setDraft] = useState<ClientDraft>(() => ({
    ...(Object.fromEntries(TEXT_FIELDS.map((field) => [field, initial[field] ?? ""])) as Record<(typeof TEXT_FIELDS)[number], string>),
    currency: initial.currency,
    documentLocale: initial.documentLocale ?? "",
  }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const unsavedDialog = useUnsavedChanges(dirty && !saving);
  const backHref = initial.id ? `/app/clients/${initial.id}` : "/app/clients";

  const bind = (field: keyof ClientDraft) => ({
    name: field,
    value: draft[field],
    error: errors[field],
    onChange: (event: { target: { value: string } }) => {
      setDraft({ ...draft, [field]: event.target.value });
      setDirty(true);
    },
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid: FieldErrors = {};
    if (!draft.name.trim()) invalid.name = t("clients.form.nameRequired");
    if (draft.email.trim() && !/^\S+@\S+\.\S+$/.test(draft.email.trim())) invalid.email = t("clients.form.emailInvalid");
    setErrors(invalid);
    setFormError(null);
    if (Object.keys(invalid).length > 0) return;

    setSaving(true);
    try {
      const client = await apiRequest<{ id: string }>(initial.id ? `/api/clients/${initial.id}` : "/api/clients", {
        method: initial.id ? "PUT" : "POST",
        body: { ...draft, documentLocale: draft.documentLocale || null },
      });
      setDirty(false);
      notify({ title: t("clients.saved"), variant: "success" });
      openPage(`/app/clients/${client.id}`);
      router.refresh();
    } catch (failure) {
      const message = describeError(failure, t);
      if (failure instanceof ApiRequestError && failure.field === "email") setErrors({ email: message });
      else setFormError(message);
      setSaving(false);
    }
  };

  const optional = t("common.optional");
  return (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={!hydrated || saving} className="flex min-w-0 flex-col gap-5">
        <Section>
          <SectionHeader title={t("clients.contact")} />
          <SectionBody className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("clients.form.name")} required maxLength={200} autoComplete="off" {...bind("name")} />
            <TextField label={t("clients.form.company")} optionalLabel={optional} maxLength={200} autoComplete="off" {...bind("company")} />
            <TextField label={t("common.email")} optionalLabel={optional} type="email" maxLength={320} autoComplete="off" hint={t("clients.form.emailHint")} {...bind("email")} />
            <TextField label={t("clients.form.phone")} optionalLabel={optional} type="tel" maxLength={40} autoComplete="off" {...bind("phone")} />
          </SectionBody>
        </Section>
        <Section>
          <SectionHeader title={t("clients.billing")} />
          <SectionBody className="grid gap-4 sm:grid-cols-2">
            <SelectField label={t("documents.currency")} {...bind("currency")}>
              <CurrencyOptions current={draft.currency} />
            </SelectField>
            <SelectField label={t("clients.form.language")} hint={t("clients.form.languageHint")} {...bind("documentLocale")}>
              <option value="">{t("clients.form.languageDefault")}</option>
              <option value="id">{t("settings.language.id")}</option>
              <option value="en">{t("settings.language.en")}</option>
            </SelectField>
            <TextField label={t("clients.form.taxId")} optionalLabel={optional} maxLength={40} autoComplete="off" {...bind("taxId")} />
            <TextAreaField className="sm:col-span-2" label={t("clients.form.address")} optionalLabel={optional} maxLength={500} rows={3} {...bind("address")} />
            <TextAreaField className="sm:col-span-2" label={t("clients.form.notes")} optionalLabel={optional} hint={t("clients.form.notesHint")} maxLength={2000} rows={3} {...bind("notes")} />
          </SectionBody>
        </Section>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="flex flex-row-reverse flex-wrap justify-end gap-2">
          <ButtonLink href={backHref} variant="ghost">
            {t("common.cancel")}
          </ButtonLink>
          <Button type="submit" loading={saving}>
            {t("clients.form.save")}
          </Button>
        </div>
      </fieldset>
      {unsavedDialog}
    </form>
  );
}
