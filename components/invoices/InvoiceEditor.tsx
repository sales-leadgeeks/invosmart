"use client";

import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";

import { DocumentForm } from "@/components/documents/DocumentForm";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { useOpenPage } from "@/hooks/useOpenPage";
import { apiRequest } from "@/lib/api/client";
import { endOfDay, toInstant } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import { tearOff } from "@/lib/motion/tear";
import { trackEvent } from "@/lib/telemetry";

export type InvoiceEditorInitial = ComponentProps<typeof DocumentForm>["initial"] & {
  /** Calendar dates in the workspace's time zone. */
  issuedOn: string;
  dueOn: string;
};

type InvoiceEditorProps = Pick<ComponentProps<typeof DocumentForm>, "workspaceTaxes"> & {
  initial: InvoiceEditorInitial;
  /** Set when editing. An issued invoice asks for the reason of the revision. */
  existing?: { id: string; status: string };
};

export function InvoiceEditor({ initial, workspaceTaxes, existing }: InvoiceEditorProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const openPage = useOpenPage();
  const [dates, setDates] = useState({ issuedOn: initial.issuedOn, dueOn: initial.dueOn });
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ dueOn?: string; reason?: string }>({});
  const issued = existing !== undefined && existing.status !== "DRAFT";

  const validate = () => {
    const found = {
      ...(dates.dueOn && dates.dueOn < dates.issuedOn ? { dueOn: t("invoices.form.dueBeforeIssue") } : {}),
      ...(issued && !reason.trim() ? { reason: t("invoices.form.reasonRequired") } : {}),
    };
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  return (
    <DocumentForm
      initial={initial}
      workspaceTaxes={workspaceTaxes}
      cancelHref={existing ? `/app/invoices/${existing.id}` : "/app/invoices"}
      validate={validate}
      onSave={async (payload, status, sheet) => {
        const body = {
          ...payload,
          issuedAt: toInstant(dates.issuedOn, format.timeZone).toISOString(),
          dueAt: dates.dueOn ? endOfDay(dates.dueOn, format.timeZone).toISOString() : null,
        };
        const invoice = existing
          ? await apiRequest<{ id: string }>(`/api/invoices/${existing.id}`, {
              method: "PUT",
              body: { ...body, id: existing.id, ...(issued ? { revisionReason: reason.trim() } : { status }) },
            })
          : await apiRequest<{ id: string }>("/api/invoices", { method: "POST", body: { ...body, status } });
        trackEvent(existing ? "invoice_edited" : "invoice_created", { status, itemCount: body.items.length });
        notify({ title: t(status === "SENT" && !issued ? "invoices.form.issued" : existing ? "invoices.form.updated" : "invoices.form.created"), variant: "success" });
        // The invoice leaves: the original is torn off, and the page underneath is the copy.
        if (status === "SENT" && !issued) tearOff(sheet);
        openPage(`/app/invoices/${invoice.id}`);
        router.refresh();
      }}
      before={(touch) =>
        issued ? (
          <Notice tone="warning" title={t("invoices.form.revisionTitle")}>
            <p className="mb-3">{t("invoices.form.revisionDescription")}</p>
            <TextField
              label={t("invoices.form.reason")}
              maxLength={300}
              value={reason}
              error={errors.reason}
              onChange={(event) => {
                setReason(event.target.value);
                touch();
              }}
            />
          </Notice>
        ) : null
      }
      fields={(touch) => (
        <>
          <TextField
            label={t("invoices.form.issueDate")}
            type="date"
            required
            value={dates.issuedOn}
            onChange={(event) => {
              if (!event.target.value) return;
              setDates({ ...dates, issuedOn: event.target.value });
              touch();
            }}
          />
          <TextField
            label={t("invoices.dueDate")}
            type="date"
            optionalLabel={t("common.optional")}
            min={dates.issuedOn}
            value={dates.dueOn}
            error={errors.dueOn}
            onChange={(event) => {
              setDates({ ...dates, dueOn: event.target.value });
              touch();
            }}
          />
        </>
      )}
      actions={(busy) =>
        issued ? (
          <Button type="submit" value="REVISE" loading={busy !== null}>
            {t("invoices.form.saveRevision")}
          </Button>
        ) : (
          <>
            {/* First, because Enter in a field presses the first one, and issuing cannot be undone. */}
            <Button type="submit" value="DRAFT" variant="secondary" loading={busy === "DRAFT"}>
              {t("invoices.form.saveDraft")}
            </Button>
            <Button type="submit" value="SENT" loading={busy === "SENT"}>
              {t("invoices.form.issue")}
            </Button>
          </>
        )
      }
    />
  );
}
