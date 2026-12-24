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
import { endOfDay, toInstant } from "@/lib/dates";
import { createDraft, parseDraft, taxOptions, type DocumentDraft, type DraftErrors } from "@/lib/documents/draft";
import { useTranslation } from "@/lib/i18n";
import type { Discount, LineInput, TaxRef } from "@/lib/invoices/calculate";
import { trackEvent } from "@/lib/telemetry";

export type InvoiceEditorInitial = {
  client?: string | null;
  clientId?: string | null;
  currency: string;
  items?: LineInput[];
  taxes: TaxRef[];
  taxInclusive: boolean;
  discount?: Discount | null;
  notes?: string | null;
  /** Calendar dates in the workspace's time zone. */
  issuedOn: string;
  dueOn: string;
};

type InvoiceEditorProps = {
  initial: InvoiceEditorInitial;
  /** Active taxes of the workspace. */
  workspaceTaxes: TaxRef[];
  /** Set when editing. An issued invoice asks for the reason of the revision. */
  existing?: { id: string; status: string };
};

const noErrors: DraftErrors = { lines: {} };

export function InvoiceEditor({ initial, workspaceTaxes, existing }: InvoiceEditorProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const hydrated = useHydrated();
  const [draft, setDraft] = useState<DocumentDraft>(() => createDraft(initial));
  const [dates, setDates] = useState({ issuedOn: initial.issuedOn, dueOn: initial.dueOn });
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<DraftErrors>(noErrors);
  const [dateError, setDateError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"DRAFT" | "SENT" | null>(null);
  const [dirty, setDirty] = useState(false);
  const unsavedDialog = useUnsavedChanges(dirty && saving === null);

  const taxes = useMemo(() => taxOptions(workspaceTaxes, initial.items ?? [], initial.taxes), [workspaceTaxes, initial]);
  const issued = existing !== undefined && existing.status !== "DRAFT";

  const save = async (status: "DRAFT" | "SENT") => {
    const parsed = parseDraft(draft, taxes);
    const wrongDates = dates.dueOn && dates.dueOn < dates.issuedOn ? t("invoices.form.dueBeforeIssue") : null;
    const missingReason = issued && !reason.trim() ? t("invoices.form.reasonRequired") : null;
    setErrors(parsed.ok ? noErrors : parsed.errors);
    setDateError(wrongDates);
    setReasonError(missingReason);
    if (!parsed.ok || wrongDates || missingReason) {
      setFormError(t(!parsed.ok && parsed.errors.form ? parsed.errors.form : "documents.errors.checkForm"));
      return;
    }

    setFormError(null);
    setSaving(status);
    const body = {
      ...parsed.payload,
      issuedAt: toInstant(dates.issuedOn, format.timeZone).toISOString(),
      dueAt: dates.dueOn ? endOfDay(dates.dueOn, format.timeZone).toISOString() : null,
    };
    try {
      const invoice = existing
        ? await apiRequest<{ id: string }>(`/api/invoices/${existing.id}`, {
            method: "PUT",
            body: { ...body, id: existing.id, ...(issued ? { revisionReason: reason.trim() } : { status }) },
          })
        : await apiRequest<{ id: string }>("/api/invoices", { method: "POST", body: { ...body, status } });
      trackEvent(existing ? "invoice_edited" : "invoice_created", { status, itemCount: body.items.length });
      setDirty(false);
      notify({ title: t(existing ? "invoices.form.updated" : "invoices.form.created"), variant: "success" });
      router.push(`/app/invoices/${invoice.id}`);
      router.refresh();
    } catch (failure) {
      setFormError(describeError(failure, t));
      setSaving(null);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    void save(action === "SENT" ? "SENT" : "DRAFT");
  };

  return (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={!hydrated || saving !== null} className="flex min-w-0 flex-col gap-5">
        {issued ? (
          <Notice tone="warning" title={t("invoices.form.revisionTitle")}>
            <p className="mb-3">{t("invoices.form.revisionDescription")}</p>
            <TextField
              label={t("invoices.form.reason")}
              maxLength={300}
              value={reason}
              error={reasonError}
              onChange={(event) => {
                setReason(event.target.value);
                setDirty(true);
              }}
            />
          </Notice>
        ) : null}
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
            label={t("invoices.form.issueDate")}
            type="date"
            required
            value={dates.issuedOn}
            onChange={(event) => {
              if (!event.target.value) return;
              setDates({ ...dates, issuedOn: event.target.value });
              setDirty(true);
            }}
          />
          <TextField
            label={t("invoices.dueDate")}
            type="date"
            optionalLabel={t("common.optional")}
            min={dates.issuedOn}
            value={dates.dueOn}
            error={dateError}
            onChange={(event) => {
              setDates({ ...dates, dueOn: event.target.value });
              setDirty(true);
            }}
          />
        </DocumentEditor>

        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <ButtonLink href={existing ? `/app/invoices/${existing.id}` : "/app/dashboard"} variant="ghost">
            {t("common.cancel")}
          </ButtonLink>
          {issued ? (
            <Button type="submit" value="DRAFT" loading={saving !== null}>
              {t("invoices.form.saveRevision")}
            </Button>
          ) : (
            <>
              <Button type="submit" value="DRAFT" variant="secondary" loading={saving === "DRAFT"}>
                {t("invoices.form.saveDraft")}
              </Button>
              <Button type="submit" value="SENT" loading={saving === "SENT"}>
                {t("invoices.form.issue")}
              </Button>
            </>
          )}
        </div>
      </fieldset>
      {unsavedDialog}
    </form>
  );
}
