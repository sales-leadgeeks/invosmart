"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { openSnap, SnapScript } from "@/components/payments/snap";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Section";
import { useTranslation } from "@/lib/i18n";

type Provider = "stripe" | "midtrans";

type SharePayButtonProps = {
  invoiceId: string;
  token: string;
  stripeEnabled: boolean;
  midtransEnabled: boolean;
  /** Provider chosen by the server (lib/payments/checkout.ts pickShareCheckoutProvider). */
  defaultProvider: Provider;
  /** Start the default provider once on mount (`?action=pay` from the invoice email). */
  autoStart: boolean;
};

type CheckoutResponse =
  | { provider: "stripe"; url: string }
  | { provider: "midtrans"; token: string; redirectUrl: string | null }
  | { error?: string; retry?: boolean };

// At most 4 requests per click, well inside the route's share-checkout rate
// limit (20/min per IP, app/api/share/checkout/route.ts).
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1_500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Drop `action=pay` from the address bar so that coming back from the
 * provider (Back, or a reload) does not start another checkout.
 */
function dropAutoStartParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("action")) return;
  url.searchParams.delete("action");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

async function requestCheckout(body: { invoiceId: string; token: string; provider: Provider }) {
  for (let attempt = 0; ; attempt += 1) {
    // Plain fetch: the share-token checkout is CSRF-exempt and this public
    // page never receives a CSRF cookie.
    const response = await fetch("/api/share/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as CheckoutResponse;
    if (response.ok) return data;
    // 409 retry: the checkout is still being prepared. 503 retry: the
    // provider call failed and the server accepts a new attempt shortly.
    if ((response.status === 409 || response.status === 503) && "retry" in data && data.retry && attempt < MAX_RETRIES) {
      await sleep(RETRY_DELAY_MS);
      continue;
    }
    throw new Error("checkout_failed");
  }
}

export default function SharePayButton({
  invoiceId,
  token,
  stripeEnabled,
  midtransEnabled,
  defaultProvider,
  autoStart,
}: SharePayButtonProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [loading, setLoading] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoStarted = useRef(false);

  const returnTo = useCallback(
    (payment: "success" | "pending") => {
      const params = new URLSearchParams({ token, payment });
      router.replace(`/share/${encodeURIComponent(invoiceId)}?${params.toString()}`);
    },
    [invoiceId, router, token],
  );

  const start = useCallback(
    async (provider: Provider) => {
      setLoading(provider);
      setError(null);
      dropAutoStartParam();
      try {
        const data = await requestCheckout({ invoiceId, token, provider });
        if ("url" in data && data.url) {
          window.location.assign(data.url);
          return;
        }
        if ("token" in data && data.token) {
          await openSnap(data.token, {
            onSuccess: () => returnTo("success"),
            onPending: () => returnTo("pending"),
            onError: () => {
              setError(t("payments.failed"));
              setLoading(null);
            },
            onClose: () => setLoading(null),
          });
          return;
        }
        throw new Error("checkout_failed");
      } catch {
        setError(t("share.startFailed"));
        setLoading(null);
      }
    },
    [invoiceId, returnTo, t, token],
  );

  // Back from the provider can restore this page from the back/forward cache
  // with the button still showing "Starting payment…".
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLoading(null);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void start(defaultProvider);
  }, [autoStart, defaultProvider, start]);

  const secondary: Provider | null =
    defaultProvider === "stripe" ? (midtransEnabled ? "midtrans" : null) : stripeEnabled ? "stripe" : null;

  return (
    <section aria-label={t("share.payment")}>
      {midtransEnabled ? <SnapScript /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button className="min-h-12 px-8! text-lg!" loading={loading === defaultProvider} disabled={loading !== null} onClick={() => void start(defaultProvider)}>
          {t("share.payNow")}
        </Button>
        {secondary ? (
          <Button variant="secondary" className="min-h-12" loading={loading === secondary} disabled={loading !== null} onClick={() => void start(secondary)}>
            {t("share.payWith", { provider: t(`payments.providers.${secondary}`) })}
          </Button>
        ) : null}
      </div>
      {error ? (
        <Notice tone="danger" className="mt-3">
          {error}
        </Notice>
      ) : null}
    </section>
  );
}
