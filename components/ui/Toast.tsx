"use client";

import { ChevronDown, Pin, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { StepMark } from "@/components/ui/Steps";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

export type ToastMessage = {
  title: string;
  description?: string;
  variant?: "default" | "success" | "error";
};

/** Long enough to read two lines. */
const STAYS_MS = 6_000;

const iconButton = "inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-press hover:bg-overlay/10";

type ToastProps = { toast: ToastMessage; leaving?: boolean; onDismiss: () => void };

/**
 * A short message that something finished. A line shows how long it stays; it
 * waits while somebody points at it or is inside it, and a click keeps it. A
 * problem has no line: it stays until it was read. What cannot be undone is
 * asked in a dialog first, never announced here for the first time.
 */
export function Toast({ toast: { title, description, variant = "default" }, leaving, onDismiss }: ToastProps) {
  const { t } = useTranslation();
  const id = useId();
  const [held, setHeld] = useState(false);
  const [kept, setKept] = useState(variant === "error");
  const [open, setOpen] = useState(false);
  const left = useRef(STAYS_MS);
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });

  useEffect(() => {
    if (held || kept || leaving) return;
    const since = Date.now();
    const timer = window.setTimeout(() => dismiss.current(), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current -= Date.now() - since;
    };
  }, [held, kept, leaving]);

  const keep = () => {
    setKept(true);
    if (description) setOpen((current) => !current);
  };
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      data-leaving={leaving || undefined}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="slip opens pointer-events-auto relative overflow-hidden shadow-slip"
    >
      {/* A pointer can use the whole message; the button does the same for a keyboard. */}
      <div onClick={keep} className="flex min-h-11 cursor-pointer items-center gap-2.5 py-1 pl-3.5 pr-1.5">
        {variant === "success" ? <StepMark state="done" draw className="size-5" /> : null}
        <p className={cn("min-w-0 flex-1 py-1 font-semibold", variant === "error" && "text-danger")}>{title}</p>
        {description ? (
          <button type="button" aria-expanded={open} aria-controls={id} aria-label={t("invoices.details")} className={iconButton}>
            <ChevronDown className={cn("size-4 transition-transform duration-small", open && "rotate-180")} aria-hidden />
          </button>
        ) : variant === "error" ? null : (
          <button type="button" aria-pressed={kept} aria-label={t("common.keepOpen")} title={t("common.keepOpen")} className={iconButton}>
            <Pin className={cn("size-4 transition-transform duration-small", kept && "-rotate-45 fill-current")} aria-hidden />
          </button>
        )}
        <button
          type="button"
          aria-label={t("common.dismiss")}
          className={iconButton}
          onClick={(event) => {
            event.stopPropagation();
            onDismiss();
          }}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {description ? (
        <p id={id} hidden={!open} className="border-t border-line px-3.5 py-2.5">
          {description}
        </p>
      ) : null}
      {kept ? null : <span aria-hidden className="toast-time" style={{ animationDuration: `${STAYS_MS}ms`, animationPlayState: held ? "paused" : "running" }} />}
    </div>
  );
}
