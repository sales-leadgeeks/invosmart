"use client";

import { BadgeCheck, Download, Receipt } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type ReceiptActionProps = {
  paymentId: string;
  receipt: { id: string; number: string; verifyToken?: string } | null;
  /** False for viewers, refunded payments and when receipts are turned off. */
  canCreate: boolean;
};

const linkClass = "inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-primary-ink underline-offset-2 hover:underline";

/** The receipt of a payment, or the button that creates it. */
export function ReceiptAction({ paymentId, receipt, canCreate }: ReceiptActionProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (receipt) {
    return (
      <span className="inline-flex items-center">
        <a href={`/api/receipts/${receipt.id}/pdf`} className={linkClass}>
          <Download className="size-4" aria-hidden />
          <span className="max-sm:sr-only">{receipt.number}</span>
        </a>
        {receipt.verifyToken ? (
          <a href={`/receipts/${receipt.id}/verify?token=${receipt.verifyToken}`} className={linkClass} aria-label={t("receipts.verifyNamed", { number: receipt.number })}>
            <BadgeCheck className="size-4" aria-hidden />
          </a>
        ) : null}
      </span>
    );
  }
  if (!canCreate) return <span className="text-muted">–</span>;

  const create = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/receipts/create", { method: "POST", body: { paymentId } });
      notify({ title: t("payments.receiptCreated"), variant: "success" });
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" variant="secondary" icon={<Receipt className="size-4" aria-hidden />} loading={busy} onClick={() => void create()} className="max-sm:px-2">
      <span className="max-sm:sr-only">{t("payments.createReceipt")}</span>
    </Button>
  );
}
