"use client";

import { X } from "lucide-react";
import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { useLeaving } from "@/components/motion/Leaves";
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

/** The newest value from while `current` was true. */
const useLast = <T extends object>(value: T, current: boolean): T => {
  const [last, setLast] = useState(value);
  const changed = (Object.keys(value) as Array<keyof T>).some((key) => value[key] !== last[key]);
  if (current && changed) setLast(value);
  return current ? value : last;
};

/**
 * Modal on the native <dialog>: the browser traps focus, makes the page inert,
 * closes on Escape and gives focus back to the element that opened it.
 */
export function Dialog({ open, onClose, title, description, children, footer, role = "dialog", size = "sm" }: DialogProps) {
  const taken = useLeaving();
  const shown = open && !taken;
  const { present, leaving } = usePresence(shown);
  const ref = useModalDialog(shown);
  const id = useId();
  const { t } = useTranslation();
  // The owner may have forgotten already what it asked. It keeps saying so until it is gone.
  const said = useLast({ title, description, children, footer }, shown);

  // Text that is selected in a field can end outside. Only a press that also began there closes it.
  const pressed = useRef<EventTarget | null>(null);
  const closeOnBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget && pressed.current === event.currentTarget) onClose();
  };

  return (
    <dialog
      ref={ref}
      role={role}
      data-leaving={leaving || undefined}
      aria-labelledby={`${id}-title`}
      aria-describedby={said.description ? `${id}-description` : undefined}
      onPointerDown={(event) => (pressed.current = event.target)}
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
                {said.title}
              </h2>
              {said.description ? (
                <p id={`${id}-description`} className="mt-1.5 max-w-[60ch] text-sm">
                  {said.description}
                </p>
              ) : null}
            </div>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("common.close")} className="-mr-2 px-2! no-underline!">
              <X className="size-4" aria-hidden />
            </Button>
          </header>
          {said.children ? <div className="overflow-y-auto px-5 py-4">{said.children}</div> : <div className="h-4" />}
          {/* What goes wrong while it is open is said here: the page behind it cannot be reached (context/ToastContext.tsx). */}
          <div data-messages className="flex flex-col gap-2 px-5 not-empty:pb-4" />
          {said.footer ? <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4">{said.footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
