"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "@/lib/i18n";

type ToastVariant = "default" | "success" | "error";

type ToastMessage = {
  title: string;
  description?: string;
  variant?: ToastVariant;
};

type ToastRecord = ToastMessage & { id: number };

type ToastContextValue = {
  notify: (toast: ToastMessage) => number;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const variantClassName: Record<ToastVariant, string> = {
  default: "border-line",
  success: "border-success/50",
  error: "border-danger/60",
};

const AUTO_DISMISS_MS = 6000;

export const ToastProvider = ({ children }: { children: React.ReactNode }) => {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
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
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timeout = timeouts.current.get(id);
    if (timeout) {
      window.clearTimeout(timeout);
      timeouts.current.delete(id);
    }
  }, []);

  const notify = useCallback<ToastContextValue["notify"]>(
    (toast) => {
      const id = ++idRef.current;
      const record: ToastRecord = { id, ...toast };
      setToasts((current) => [...current, record]);

      // A problem stays until it was read.
      if (toast.variant !== "error") timeouts.current.set(id, window.setTimeout(() => dismiss(id), AUTO_DISMISS_MS));

      return id;
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({ notify, dismiss }),
    [dismiss, notify],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-96"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.variant === "error" ? "alert" : "status"}
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border bg-raised px-4 py-3 shadow-lg ${
              variantClassName[toast.variant ?? "default"]
            }`}
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">{toast.title}</p>
              {toast.description ? <p className="mt-0.5 text-sm text-muted">{toast.description}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label={t("common.dismiss")}
              className="-m-1 rounded-md p-1 text-muted hover:text-text"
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
