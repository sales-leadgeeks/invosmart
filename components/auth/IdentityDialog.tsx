"use client";

import { useState, type ReactNode } from "react";

import { FormDialog } from "@/components/ui/FormDialog";
import { ApiRequestError, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { ConfirmIdentityField, type Identity } from "./ConfirmIdentityField";

type IdentityDialogProps = {
  identity: Identity;
  title: string;
  description: string;
  submitLabel: string;
  children?: ReactNode;
  /** Gets what the person typed; a failure about it is shown at the field. */
  onConfirm: (confirm: string) => Promise<void>;
  onClose: () => void;
};

/** A dialog for an action that cannot be undone, which asks for the password again. */
export function IdentityDialog({ identity, children, onConfirm, onClose, ...dialog }: IdentityDialogProps) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string>();
  return (
    <FormDialog
      open
      tone="danger"
      size="sm"
      onClose={onClose}
      {...dialog}
      onSubmit={async () => {
        setError(undefined);
        try {
          await onConfirm(confirm);
        } catch (failure) {
          if (!(failure instanceof ApiRequestError) || failure.field !== "confirm") throw failure;
          setError(describeError(failure, t));
        }
        // The caller closes the dialog, or leaves the page.
        return false;
      }}
    >
      {children}
      <ConfirmIdentityField {...identity} value={confirm} error={error} onChange={setConfirm} />
    </FormDialog>
  );
}
