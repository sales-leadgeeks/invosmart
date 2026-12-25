"use client";

import { useState } from "react";

import { TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type SendEmailDialogProps = {
  open: boolean;
  /** The endpoint that sends the document: `POST { to }`. */
  path: string;
  title: string;
  defaultEmail: string;
  onClose: () => void;
  onSent: () => void;
};

export function SendEmailDialog({ open, path, title, defaultEmail, onClose, onSent }: SendEmailDialogProps) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(defaultEmail);
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={title}
      description={t("invoices.send.description")}
      submitLabel={t("invoices.send.submit")}
      onSubmit={async () => {
        await apiRequest(path, { method: "POST", body: { to: email.trim() } });
        onSent();
      }}
    >
      <TextField
        label={t("invoices.send.recipient")}
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
    </FormDialog>
  );
}
