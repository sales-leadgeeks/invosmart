"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Notice } from "@/components/ui/Section";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { openSnap } from "./snap";

export type PaymentProvider = "stripe" | "midtrans";

type CheckoutDialogProps = {
  open: boolean;
  invoiceId: string;
  /** Providers that are configured and can charge the invoice currency. */
  providers: PaymentProvider[];
  onClose: () => void;
};

/** Starts an online payment for a member, for example at a counter or on a call. */
export function CheckoutDialog({ open, invoiceId, providers, onClose }: CheckoutDialogProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [starting, setStarting] = useState<PaymentProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async (provider: PaymentProvider) => {
    setStarting(provider);
    setError(null);
    try {
      if (provider === "stripe") {
        const { url } = await apiRequest<{ url: string }>("/api/payments/stripe/create-session", { method: "POST", body: { invoiceId } });
        window.location.assign(url);
        return;
      }
      const { token } = await apiRequest<{ token: string }>("/api/payments/midtrans/create", { method: "POST", body: { invoiceId } });
      const finish = (result: "success" | "pending") => () => {
        setStarting(null);
        onClose();
        router.replace(`/app/invoices/${invoiceId}?payment=${result}`);
        router.refresh();
      };
      await openSnap(token, {
        onSuccess: finish("success"),
        onPending: finish("pending"),
        onClose: () => setStarting(null),
        onError: () => {
          setStarting(null);
          setError(t("payments.failed"));
        },
      });
    } catch (failure) {
      setStarting(null);
      setError(describeError(failure, t));
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={t("payments.onlineTitle")} description={t("payments.onlineDescription")}>
      <div className="flex flex-col gap-2">
        {providers.map((provider) => (
          <Button
            key={provider}
            variant="secondary"
            className="justify-between"
            loading={starting === provider}
            disabled={starting !== null}
            onClick={() => void start(provider)}
          >
            <span>{t(`payments.providers.${provider}`)}</span>
            <span className="text-xs font-normal text-muted">{t(`payments.methods.${provider}`)}</span>
          </Button>
        ))}
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </div>
    </Dialog>
  );
}
