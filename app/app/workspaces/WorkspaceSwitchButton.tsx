"use client";

import { useState } from "react";
import { csrfFetch } from "@/lib/security/csrf-client";

export function WorkspaceSwitchButton({ organizationId, active }: { organizationId: string; active: boolean }) {
  const [busy, setBusy] = useState(false);

  if (active) return null;

  const switchWorkspace = async () => {
    setBusy(true);
    try {
      const response = await csrfFetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId }),
      });
      if (response.ok) window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={switchWorkspace} disabled={busy} className="mt-4 rounded-full border border-primary/30 px-4 py-2 text-sm text-primary-ink-ink hover:border-primary/70 disabled:opacity-50">
      {busy ? "Switching…" : "Switch workspace"}
    </button>
  );
}
