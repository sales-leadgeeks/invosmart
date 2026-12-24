"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { DocumentEditor } from "@/components/documents/DocumentEditor";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { useToast } from "@/context/ToastContext";
import { useHydrated } from "@/hooks/useHydrated";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { apiRequest, describeError } from "@/lib/api/client";
import { createDraft, parseDraft, taxOptions, type DraftErrors } from "@/lib/documents/draft";
import { useTranslation } from "@/lib/i18n";
import type { TaxRef } from "@/lib/invoices/calculate";

type TemplateEditorProps = {
  id?: string;
  name: string;
  initial: Parameters<typeof createDraft>[0];
  workspaceTaxes: TaxRef[];
};

export function TemplateEditor({ id, name: initialName, initial, workspaceTaxes }: TemplateEditorProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const hydrated = useHydrated();
  const [name, setName] = useState(initialName);
  const [draft, setDraft] = useState(() => createDraft(initial));
  const [errors, setErrors] = useState<DraftErrors>({ lines: {} });
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const unsavedDialog = useUnsavedChanges(dirty && !saving);
  const taxes = useMemo(() => taxOptions(workspaceTaxes, initial.items ?? [], initial.taxes), [workspaceTaxes, initial]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseDraft(draft, taxes);
    setErrors(parsed.ok ? { lines: {} } : parsed.errors);
    setNameError(name.trim() ? null : t("templates.nameRequired"));
    if (!parsed.ok || !name.trim()) {
      setFormError(t(!parsed.ok && parsed.errors.form ? parsed.errors.form : "documents.errors.checkForm"));
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await apiRequest(id ? `/api/invoices/templates/${id}` : "/api/invoices/templates", {
        method: id ? "PUT" : "POST",
        body: { ...parsed.payload, name: name.trim() },
      });
      setDirty(false);
      notify({ title: t("templates.saved"), variant: "success" });
      router.push("/app/invoices/templates");
      router.refresh();
    } catch (failure) {
      setFormError(describeError(failure, t));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={!hydrated || saving} className="flex min-w-0 flex-col gap-5">
        <DocumentEditor
          draft={draft}
          errors={errors}
          taxes={taxes}
          onChange={(next) => {
            setDraft(next);
            setDirty(true);
          }}
        >
          <TextField
            label={t("templates.name")}
            maxLength={200}
            value={name}
            error={nameError}
            onChange={(event) => {
              setName(event.target.value);
              setDirty(true);
            }}
          />
        </DocumentEditor>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="flex justify-end gap-2">
          <ButtonLink href="/app/invoices/templates" variant="ghost">
            {t("common.cancel")}
          </ButtonLink>
          <Button type="submit" loading={saving}>
            {t("templates.save")}
          </Button>
        </div>
      </fieldset>
      {unsavedDialog}
    </form>
  );
}
