import Script from "next/script";

import { getSnapScriptUrl } from "@/lib/security/csp";

export type SnapCallbacks = Partial<Record<"onSuccess" | "onPending" | "onError" | "onClose", () => void>>;
type Snap = { pay: (token: string, callbacks: SnapCallbacks) => void };

const SNAP_WAIT_MS = 10_000;

/** Midtrans' popup script; render it on pages that can start a Midtrans payment. */
export const SnapScript = () => (
  <Script
    src={getSnapScriptUrl(process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY)}
    data-client-key={process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY}
    strategy="afterInteractive"
  />
);

/** Opens the popup once snap.js has loaded; rejects when it does not load in time. */
export const openSnap = async (token: string, callbacks: SnapCallbacks): Promise<void> => {
  const deadline = Date.now() + SNAP_WAIT_MS;
  for (;;) {
    const { snap } = window as unknown as { snap?: Snap };
    if (typeof snap?.pay === "function") {
      snap.pay(token, callbacks);
      return;
    }
    if (Date.now() > deadline) throw new Error("snap.js did not load");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
};
