"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";
import { usePresence } from "@/lib/motion/usePresence";

type PopoverProps = {
  /** Accessible name of the button. */
  label: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  triggerClassName?: string;
  panelClassName?: string;
};

/** Disclosure button with a floating panel; closes on Escape, outside click and focus leaving. */
export function Popover({ label, trigger, children, align = "end", triggerClassName, panelClassName }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const { present, leaving } = usePresence(open);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const buttonId = useId();
  /** After a choice focus goes back to the button, also so that a dialog opened by it returns there. */
  const close = useCallback(() => {
    setOpen(false);
    document.getElementById(buttonId)?.focus();
  }, [buttonId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [close, open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        id={buttonId}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((current) => !current)}
        className={cn("inline-flex min-h-10 items-center gap-2 rounded-sm px-2 text-sm text-text transition-colors duration-feedback hover:bg-overlay/10", triggerClassName)}
      >
        {trigger}
      </button>
      {present ? (
        <div
          id={panelId}
          data-from="button"
          data-leaving={leaving || undefined}
          inert={leaving || undefined}
          className={cn(
            "slip opens absolute top-full z-40 mt-1 max-h-[70vh] w-64 overflow-y-auto py-1 shadow-slip",
            align === "end" ? "right-0" : "left-0",
            panelClassName,
          )}
        >
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

export const menuItemClass =
  "flex min-h-10 w-full items-center gap-2.5 px-3 text-left text-sm text-text transition-colors duration-feedback hover:bg-overlay/10 disabled:cursor-not-allowed disabled:opacity-50 aria-[current=page]:font-semibold aria-[current=true]:font-semibold";
