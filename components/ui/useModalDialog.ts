"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Shows a <dialog> as a modal while `open`. It is closed before it leaves the
 * page: that is what makes the browser give focus back to where it was.
 */
export const useModalDialog = (open = true) => {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);
  return ref;
};
