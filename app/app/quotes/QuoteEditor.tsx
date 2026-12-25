"use client";

import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";

import { DocumentForm } from "@/components/documents/DocumentForm";
import { Button } from "@/components/ui/Button";
import { CopiesBehind } from "@/components/motion/HeldPaper";
import { TextField } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type QuoteEditorProps = Pick<ComponentProps<typeof DocumentForm>, "initial" | "workspaceTaxes"> & {
  id?: string;
  /** Calendar dates in the workspace's time zone. */
  issuedOn: string;
  validUntil: string;
  /** The client already has the link and will see the change. */
  sent?: boolean;
};

export function QuoteEditor({ id, initial, workspaceTaxes, issuedOn, validUntil, sent = false }: QuoteEditorProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [dates, setDates] = useState({ issuedOn, validUntil });
  const [error, setError] = useState<string>();

  return (
    <>
    {sent ? null : <CopiesBehind />}
    <DocumentForm
      initial={initial}
      workspaceTaxes={workspaceTaxes}
      cancelHref={id ? `/app/quotes/${id}` : "/app/quotes"}
      validate={() => {
        const problem = dates.validUntil && dates.validUntil < dates.issuedOn ? t("quotes.expiresBeforeIssue") : undefined;
        setError(problem);
        return !problem;
      }}
      onSave={async (payload) => {
        const quote = await apiRequest<{ id: string }>(id ? `/api/quotes/${id}` : "/api/quotes", {
          method: id ? "PUT" : "POST",
          body: { ...payload, issuedOn: dates.issuedOn, validUntil: dates.validUntil || null },
        });
        notify({ title: t("quotes.saved"), variant: "success" });
        router.push(`/app/quotes/${quote.id}`);
        router.refresh();
      }}
      before={() => (sent ? <Notice tone="warning">{t("quotes.editSentNotice")}</Notice> : null)}
      fields={(touch) => (
        <>
          <TextField
            label={t("quotes.issuedOn")}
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
            label={t("quotes.validUntil")}
            type="date"
            optionalLabel={t("common.optional")}
            min={dates.issuedOn}
            value={dates.validUntil}
            error={error}
            onChange={(event) => {
              setDates({ ...dates, validUntil: event.target.value });
              touch();
            }}
          />
        </>
      )}
      actions={(busy) => (
        <Button type="submit" value="save" loading={busy !== null}>
          {t("quotes.save")}
        </Button>
      )}
    />
    </>
  );
}
