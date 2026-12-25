"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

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

  const leaveLater = useCallback(
    (id: number) => {
      window.clearTimeout(timeouts.current.get(id));
      timeouts.current.set(id, window.setTimeout(() => dismiss(id), AUTO_DISMISS_MS));
    },
    [dismiss],
  );
  /** Nothing goes away while somebody is reading it or about to press its button. */
  const hold = (id: number) => window.clearTimeout(timeouts.current.get(id));
  const release = ({ id, variant }: ToastRecord) => variant !== "error" && leaveLater(id);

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
      if (toast.variant !== "error") leaveLater(id);

      return id;
    },
    [leaveLater],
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
            <Notice key={problem.id} tone="danger" title={problem.description ? problem.title : undefined}>
              {problem.description ?? problem.title}
            </Notice>,
            problem.place,
          )
        : null}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:w-96 lg:bottom-5"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.variant === "error" ? "alert" : "status"}
            data-leaving={toast.leaving}
            onPointerEnter={() => hold(toast.id)}
            onPointerLeave={() => release(toast)}
            onFocus={() => hold(toast.id)}
            onBlur={() => release(toast)}
            className="slip opens pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 shadow-slip"
          >
            <div className="min-w-0">
              <p className={cn("font-semibold", toast.variant === "error" && "text-danger")}>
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
