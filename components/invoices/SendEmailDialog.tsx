"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type SendEmailDialogProps = {
  open: boolean;
  invoiceId: string;
  defaultEmail: string;
  onClose: () => void;
  onSent: () => void;
};

export function SendEmailDialog({ open, invoiceId, defaultEmail, onClose, onSent }: SendEmailDialogProps) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(defaultEmail);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      await apiRequest(`/api/invoices/${invoiceId}/send-email`, { method: "POST", body: { to: email.trim() } });
      onSent();
      onClose();
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("invoices.send.title")}
      description={t("invoices.send.description")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="send-email" loading={sending}>
            {t("invoices.send.submit")}
          </Button>
        </>
      }
    >
      <form id="send-email" onSubmit={submit} className="flex flex-col gap-3">
        <TextField
          label={t("invoices.send.recipient")}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </form>
    </Dialog>
  );
}
