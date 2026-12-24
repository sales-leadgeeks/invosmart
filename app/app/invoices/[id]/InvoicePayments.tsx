"use client";

import { Download, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ReceiptAction } from "@/components/receipts/ReceiptAction";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { paymentMethodKey } from "@/lib/payments/methods";

export type PaymentView = {
  id: string;
  amount: number;
  refunded: number;
  paidAt: string;
  method: string | null;
  note: string | null;
  manual: boolean;
  receipt: { id: string; number: string } | null;
};

export type CreditNoteView = { id: string; number: string; amount: number; reason: string; issuedAt: string };

type InvoicePaymentsProps = {
  invoiceId: string;
  currency: string;
  payments: PaymentView[];
  creditNotes: CreditNoteView[];
  canWrite: boolean;
  receiptsEnabled: boolean;
};

const fileLinkClass = "inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-primary-ink underline-offset-2 hover:underline";

export function InvoicePayments({ invoiceId, currency, payments, creditNotes, canWrite, receiptsEnabled }: InvoicePaymentsProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [removing, setRemoving] = useState<PaymentView | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async (payment: PaymentView) => {
    setBusy(true);
    try {
      await apiRequest(`/api/invoices/${invoiceId}/payments/${payment.id}`, { method: "DELETE" });
      notify({ title: t("payments.removed"), variant: "success" });
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };
  // Providers report methods of their own, such as "bank_transfer" or "gopay".
  const methodName = (method: string | null) => {
    const key = paymentMethodKey(method);
    return key ? t(key) : (method ?? "–");
  };

  return (
    <>
      {payments.length > 0 ? (
        <Card>
          <CardHeader title={t("invoices.payments")} />
          <Table label={t("invoices.payments")}>
            <thead>
              <tr>
                <Th>{t("payments.date")}</Th>
                <Th>{t("payments.method")}</Th>
                <Th numeric>{t("payments.amount")}</Th>
                <Th className="text-right">
                  <span className="sr-only">{t("common.actions")}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <Tr key={payment.id}>
                  <Td className="whitespace-nowrap">{format.date(payment.paidAt)}</Td>
                  <Td>
                    {methodName(payment.method)}
                    {payment.note ? <span className="block text-xs text-muted">{payment.note}</span> : null}
                  </Td>
                  <Td numeric>
                    {formatMoney(payment.amount, currency)}
                    {payment.refunded > 0 ? (
                      <span className="block text-xs text-warning">{t("payments.refunded", { amount: formatMoney(payment.refunded, currency) })}</span>
                    ) : null}
                  </Td>
                  <Td className="whitespace-nowrap text-right">
                    <ReceiptAction paymentId={payment.id} receipt={payment.receipt} canCreate={canWrite && receiptsEnabled && payment.refunded < payment.amount} />
                    {canWrite && payment.manual && !payment.receipt ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="px-2"
                        aria-label={t("payments.removeNamed", { amount: formatMoney(payment.amount, currency) })}
                        onClick={() => setRemoving(payment)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      {creditNotes.length > 0 ? (
        <Card>
          <CardHeader title={t("invoices.creditNotes")} />
          <Table label={t("invoices.creditNotes")}>
            <thead>
              <tr>
                <Th>{t("invoices.creditNoteNumber")}</Th>
                <Th>{t("payments.date")}</Th>
                <Th>{t("invoices.reason")}</Th>
                <Th numeric>{t("payments.amount")}</Th>
              </tr>
            </thead>
            <tbody>
              {creditNotes.map((note) => (
                <Tr key={note.id}>
                  <Td className="whitespace-nowrap">
                    <a href={`/api/invoices/${invoiceId}/credit-notes/${note.id}/pdf`} target="_blank" rel="noreferrer" className={fileLinkClass}>
                      <Download className="size-4" aria-hidden />
                      {note.number}
                    </a>
                  </Td>
                  <Td className="whitespace-nowrap">{format.date(note.issuedAt)}</Td>
                  <Td className="min-w-40">{note.reason}</Td>
                  <Td numeric>{formatMoney(note.amount, currency)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      <ConfirmActionDialog
        open={removing !== null}
        title={t("payments.removeTitle")}
        description={t("payments.removeDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && void remove(removing)}
      />
    </>
  );
}
