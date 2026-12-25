"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Notice } from "@/components/ui/Section";
import { Toast, type ToastMessage } from "@/components/ui/Toast";
import { DURATION, mayMove } from "@/lib/motion/tokens";

type ToastRecord = ToastMessage & { id: number; leaving?: true };

/** A problem with what a dialog asked for. `place` is inside that dialog, and gone with it. */
type DialogProblem = ToastMessage & { id: number; place: Element };

type ToastContextValue = {
  notify: (toast: ToastMessage) => number;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider = ({ children }: { children: React.ReactNode }) => {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [problem, setProblem] = useState<DialogProblem | null>(null);
  const idRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    const remove = () => setToasts((current) => current.filter((toast) => toast.id !== id));
    if (mayMove()) {
      setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
      window.setTimeout(remove, DURATION.press);
    } else remove();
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
      return id;
    },
    [],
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
        className="pointer-events-none fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:w-88 lg:bottom-5"
      >
        {toasts.map(({ id, leaving, ...toast }) => (
          <Toast key={id} toast={toast} leaving={leaving} onDismiss={() => dismiss(id)} />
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
