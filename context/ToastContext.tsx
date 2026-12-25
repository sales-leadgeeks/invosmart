"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Mark } from "@/components/ui/Mark";
import { Notice } from "@/components/ui/Section";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { DURATION, mayMove } from "@/lib/motion/tokens";

type ToastVariant = "default" | "success" | "error";

type ToastMessage = {
  title: string;
  description?: string;
  variant?: ToastVariant;
};

type ToastRecord = ToastMessage & { id: number; leaving?: true };

/** A problem with what a dialog asked for. `place` is inside that dialog, and gone with it. */
type DialogProblem = ToastMessage & { id: number; place: Element };

type ToastContextValue = {
  notify: (toast: ToastMessage) => number;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const AUTO_DISMISS_MS = 6000;

export const ToastProvider = ({ children }: { children: React.ReactNode }) => {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [problem, setProblem] = useState<DialogProblem | null>(null);
  const idRef = useRef(0);
  const timeouts = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = timeouts.current;

    return () => {
      timers.forEach((timeout) => {
        window.clearTimeout(timeout);
      });
      timers.clear();
    };
  }, []);

  const dismiss = useCallback((id: number) => {
    const remove = () => setToasts((current) => current.filter((toast) => toast.id !== id));
    if (mayMove()) {
      setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
      window.setTimeout(remove, DURATION.leave);
    } else remove();
    const timeout = timeouts.current.get(id);
    if (timeout) {
      window.clearTimeout(timeout);
      timeouts.current.delete(id);
    }
  }, []);

  const notify = useCallback<ToastContextValue["notify"]>(
    (toast) => {
      const id = ++idRef.current;
      // The page behind an open dialog is out of reach, and so are the messages on it.
      const place = document.querySelector("dialog[open]:not([data-leaving]) [data-messages]");
      if (toast.variant === "error" && place) {
        setProblem({ ...toast, id, place });
        return id;
      }
      setProblem(null);
      const record: ToastRecord = { id, ...toast };
      setToasts((current) => [...current, record]);

      // A problem stays until it was read.
      if (toast.variant !== "error") timeouts.current.set(id, window.setTimeout(() => dismiss(id), AUTO_DISMISS_MS));

      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    // The dialog gave up at the same moment, so the page can be reached again.
    if (!problem || problem.place.closest("dialog[open]")) return;
    const timer = window.setTimeout(() => {
      const { id, title, description, variant } = problem;
      setProblem(null);
      setToasts((current) => [...current, { id, title, description, variant }]);
    });
    return () => window.clearTimeout(timer);
  }, [problem]);

  const value = useMemo<ToastContextValue>(
    () => ({ notify, dismiss }),
    [dismiss, notify],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {problem
        ? createPortal(
            <Notice tone="danger" title={problem.description ? problem.title : undefined}>
              {problem.description ?? problem.title}
            </Notice>,
            problem.place,
          )
        : null}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-96"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.variant === "error" ? "alert" : "status"}
            data-leaving={toast.leaving}
            className="slip opens pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 shadow-slip"
          >
            <div className="min-w-0">
              <p className={cn("flex items-baseline gap-2 font-semibold", toast.variant === "error" && "text-danger")}>
                {toast.variant === "success" ? <Mark share={1} className="translate-y-px text-success" /> : null}
                {toast.title}
              </p>
              {toast.description ? <p className="mt-0.5">{toast.description}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label={t("common.dismiss")}
              className="-m-1 rounded-sm p-1 text-muted hover:bg-overlay/10"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};
