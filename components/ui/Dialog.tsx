"use client";

import { X } from "lucide-react";
import { useId, type MouseEvent, type ReactNode } from "react";

import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { usePresence } from "@/lib/motion/usePresence";

import { Button } from "./Button";
import { useModalDialog } from "./useModalDialog";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  role?: "dialog" | "alertdialog";
  size?: "sm" | "md" | "lg";
};

const WIDTHS = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl" };

/**
 * Modal on the native <dialog>: the browser traps focus, makes the page inert,
 * closes on Escape and gives focus back to the element that opened it.
 */
export function Dialog({ open, onClose, title, description, children, footer, role = "dialog", size = "sm" }: DialogProps) {
  const { present, leaving } = usePresence(open);
  const ref = useModalDialog(open);
  const id = useId();
  const { t } = useTranslation();

  const closeOnBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <dialog
      ref={ref}
      role={role}
      data-leaving={leaving || undefined}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      onClick={closeOnBackdrop}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={cn(
        "slip opens m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-visible p-0 shadow-slip",
        WIDTHS[size],
      )}
    >
      {present ? (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <header className="flex items-start justify-between gap-4 px-5 pt-4">
            <div>
              <h2 id={`${id}-title`} className="text-xl">
                {title}
              </h2>
              {description ? (
                <p id={`${id}-description`} className="mt-1.5 max-w-[60ch] text-sm">
                  {description}
                </p>
              ) : null}
            </div>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("common.close")} className="-mr-2 px-2! no-underline!">
              <X className="size-4" aria-hidden />
            </Button>
          </header>
          {children ? <div className="overflow-y-auto px-5 py-4">{children}</div> : <div className="h-4" />}
          {footer ? <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
