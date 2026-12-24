"use client";

import { useTranslation } from "@/lib/i18n";

import { Button } from "./Button";
import { Dialog } from "./Dialog";

type ConfirmActionDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
  confirmTone?: "default" | "destructive";
  loading?: boolean;
};

export const ConfirmActionDialog = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
  confirmTone = "default",
  loading = false,
}: ConfirmActionDialogProps) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      role="alertdialog"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {cancelLabel ?? t("common.cancel")}
          </Button>
          <Button variant={confirmTone === "destructive" ? "danger" : "primary"} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
};
