"use client";

import { useEffect, useState, type ReactNode } from "react";

import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { useOpenPage } from "@/hooks/useOpenPage";
import { useTranslation } from "@/lib/i18n";

/**
 * Asks before leaving a page with unsaved input: the browser's own prompt for
 * reloads and closed tabs, a dialog for links inside the app. Render the
 * returned element somewhere in the form.
 */
export const useUnsavedChanges = (dirty: boolean): ReactNode => {
  const { t } = useTranslation();
  const openPage = useOpenPage();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return (
    <ConfirmActionDialog
      open={target !== null}
      title={t("unsaved.title")}
      description={t("unsaved.description")}
      confirmLabel={t("unsaved.leave")}
      cancelLabel={t("unsaved.stay")}
      confirmTone="destructive"
      onClose={() => setTarget(null)}
      onConfirm={() => {
        if (target) openPage(target);
        setTarget(null);
      }}
    />
  );
};
