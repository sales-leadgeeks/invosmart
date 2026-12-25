"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";

import { describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { Button } from "./Button";
import { Notice } from "./Section";
import { Dialog } from "./Dialog";

type FormDialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  submitLabel: ReactNode;
  tone?: "primary" | "danger";
  size?: "sm" | "md" | "lg";
  children: ReactNode;
  /** Resolves on success, which closes the dialog. Return false to keep it open after a field error. */
  onSubmit: () => Promise<unknown>;
};

/** A dialog around one form: pending state, server errors, Enter to submit. */
export function FormDialog({ open, onClose, title, description, submitLabel, tone = "primary", size, children, onSubmit }: FormDialogProps) {
  const { t } = useTranslation();
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if ((await onSubmit()) !== false) close();
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} variant={tone} loading={busy}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {children}
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </form>
    </Dialog>
  );
}
