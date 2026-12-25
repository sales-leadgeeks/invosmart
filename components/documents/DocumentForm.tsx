"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";

import { DocumentEditor } from "@/components/documents/DocumentEditor";
import { ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Section";
import { useHydrated } from "@/hooks/useHydrated";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { describeError } from "@/lib/api/client";
import { createDraft, parseDraft, taxOptions, type DocumentPayload, type DraftErrors } from "@/lib/documents/draft";
import { useTranslation } from "@/lib/i18n";
import type { TaxRef } from "@/lib/invoices/calculate";

type DocumentFormProps = {
  initial: Parameters<typeof createDraft>[0];
  /** Active taxes of the workspace. */
  workspaceTaxes: TaxRef[];
  cancelHref: string;
  /** Shown above the document: a warning, a schedule. Call `touch` when a field in it changes. */
  before?: (touch: () => void) => ReactNode;
  /** Fields next to the client: dates, names. */
  fields?: (touch: () => void) => ReactNode;
  /** Submit buttons; `busy` is the value of the one that was pressed. */
  actions: (busy: string | null) => ReactNode;
  /** Checks the extra fields and shows their errors; false stops the save. */
  validate?: () => boolean;
  /** Saves and navigates. A rejection is shown above the buttons. */
  onSave: (payload: DocumentPayload, action: string) => Promise<void>;
};

const noErrors: DraftErrors = { lines: {} };

/** The form around a priced document: invoice, template, quote, schedule. */
export function DocumentForm({ initial, workspaceTaxes, cancelHref, before, fields, actions, validate, onSave }: DocumentFormProps) {
  const { t } = useTranslation();
  const hydrated = useHydrated();
  const [draft, setDraft] = useState(() => createDraft(initial));
  const [errors, setErrors] = useState<DraftErrors>(noErrors);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const unsavedDialog = useUnsavedChanges(dirty && busy === null);
  const taxes = useMemo(() => taxOptions(workspaceTaxes, initial.items ?? [], initial.taxes), [workspaceTaxes, initial]);
  const touch = () => setDirty(true);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ?? "save";
    const parsed = parseDraft(draft, taxes);
    const fieldsValid = validate?.() ?? true;
    setErrors(parsed.ok ? noErrors : parsed.errors);
    if (!parsed.ok || !fieldsValid) {
      setFormError(t(!parsed.ok && parsed.errors.form ? parsed.errors.form : "documents.errors.checkForm"));
      return;
    }
    setFormError(null);
    setBusy(action);
    try {
      await onSave(parsed.payload, action);
      setDirty(false);
    } catch (failure) {
      setFormError(describeError(failure, t));
      setBusy(null);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={!hydrated || busy !== null} className="flex min-w-0 flex-col gap-8">
        {before?.(touch)}
        <DocumentEditor
          draft={draft}
          errors={errors}
          taxes={taxes}
          onChange={(next) => {
            setDraft(next);
            touch();
          }}
        >
          {fields?.(touch)}
        </DocumentEditor>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <ButtonLink href={cancelHref} variant="ghost">
            {t("common.cancel")}
          </ButtonLink>
          {actions(busy)}
        </div>
      </fieldset>
      {unsavedDialog}
    </form>
  );
}
