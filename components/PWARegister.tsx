"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/Button";
import { useTranslation } from "@/lib/i18n";

/**
 * Registers the service worker and offers a reload once a new version has been
 * downloaded. It never reloads by itself: a form may be half filled in.
 */
export function PWARegister() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let registration: ServiceWorkerRegistration | undefined;

    // Without a controller this is the first installation, not an update.
    const offer = (worker: ServiceWorker | null) => {
      if (worker?.state === "installed" && navigator.serviceWorker.controller) setUpdate(worker);
    };
    const lookForUpdate = () => {
      if (document.visibilityState === "visible") void registration?.update().catch(() => undefined);
    };

    navigator.serviceWorker
      .register("/sw.js")
      .then((result) => {
        registration = result;
        offer(result.waiting);
        result.addEventListener("updatefound", () => {
          const worker = result.installing;
          worker?.addEventListener("statechange", () => offer(worker));
        });
      })
      .catch((error: unknown) => console.warn("Service worker registration failed", error));

    document.addEventListener("visibilitychange", lookForUpdate);
    return () => document.removeEventListener("visibilitychange", lookForUpdate);
  }, []);

  if (!update) return null;

  const reload = () => {
    // Another tab may have activated it already; then nothing will change here.
    if (update.state !== "installed") return window.location.reload();
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    update.postMessage("activate");
  };

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-20 z-50 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-raised px-4 py-3 text-sm shadow-lg sm:left-5 sm:right-auto lg:bottom-5"
    >
      <p>{t("pwa.updateReady")}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => setUpdate(null)}>
          {t("pwa.later")}
        </Button>
        <Button size="sm" onClick={reload}>
          {t("pwa.reload")}
        </Button>
      </div>
    </div>
  );
}
