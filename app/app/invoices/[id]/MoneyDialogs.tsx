"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { SelectField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { toCalendarDate, toInstant } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments/methods";
import { formatMoney, parseMoneyInput, toMoneyInput } from "@/lib/money";

type MoneyDialogProps = {
  open: boolean;
  onClose: () => void;
  invoiceId: string;
  currency: string;
  /** The most that can be paid or credited; also the suggested amount. */
  max: number;
};

const useAmount = (max: number, currency: string) => {
  const { t } = useTranslation();
  const [value, setValue] = useState(() => toMoneyInput(max, currency));
  const [error, setError] = useState<string | null>(null);
  /** The amount in minor units, or null after showing why it is not one. */
  const read = (): number | null => {
    const amount = parseMoneyInput(value, currency);
    const problem = !amount ? t("payments.amountInvalid") : amount > max ? t("payments.amountTooHigh", { amount: formatMoney(max, currency) }) : null;
    setError(problem);
    return problem ? null : amount;
  };
  return { read, field: { label: `${t("payments.amount")} (${currency})`, inputMode: "decimal" as const, required: true, value, error, onChange: (event: { target: { value: string } }) => setValue(event.target.value) } };
};

export function RecordPaymentDialog({ open, onClose, invoiceId, currency, max }: MoneyDialogProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const amount = useAmount(max, currency);
  const today = toCalendarDate(new Date(), format.timeZone);
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<PaymentMethod>("bank_transfer");
  const [note, setNote] = useState("");

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t("invoices.actions.recordPayment")}
      description={t("payments.recordDescription")}
      submitLabel={t("invoices.actions.recordPayment")}
      onSubmit={async () => {
        const value = amount.read();
        if (value === null) return false;
        await apiRequest(`/api/invoices/${invoiceId}/payments`, {
          method: "POST",
          body: {
            amount: value,
            paidAt: (paidOn === today ? new Date() : toInstant(paidOn, format.timeZone)).toISOString(),
            method,
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        });
        notify({ title: t("payments.recorded"), variant: "success" });
        router.refresh();
      }}
    >
      <TextField {...amount.field} />
      <TextField label={t("payments.date")} type="date" required max={today} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
      <SelectField label={t("payments.method")} value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
        {PAYMENT_METHODS.map((value) => (
          <option key={value} value={value}>
            {t(`payments.methods.${value}`)}
          </option>
        ))}
      </SelectField>
      <TextField label={t("payments.note")} optionalLabel={t("common.optional")} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
    </FormDialog>
  );
}

export function CreditNoteDialog({ open, onClose, invoiceId, currency, max }: MoneyDialogProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const amount = useAmount(max, currency);
  const [reason, setReason] = useState("");

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t("invoices.actions.createCreditNote")}
      description={t("invoices.actions.createCreditNoteDescription")}
      submitLabel={t("invoices.actions.createCreditNote")}
      onSubmit={async () => {
        const value = amount.read();
        if (value === null) return false;
        await apiRequest(`/api/invoices/${invoiceId}/credit-notes`, { method: "POST", body: { amount: value, reason: reason.trim() } });
        notify({ title: t("invoices.actions.creditNoteCreated"), variant: "success" });
        router.refresh();
      }}
    >
      <TextField {...amount.field} hint={t("invoices.actions.creditNoteHint")} />
      <TextField label={t("invoices.reason")} required maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />
    </FormDialog>
  );
}

export function VoidDialog({ open, onClose, invoiceId, number }: { open: boolean; onClose: () => void; invoiceId: string; number: string }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [reason, setReason] = useState("");

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t("invoices.actions.voidTitle", { number })}
      description={t("invoices.actions.voidDescription")}
      submitLabel={t("invoices.actions.void")}
      tone="danger"
      onSubmit={async () => {
        await apiRequest(`/api/invoices/${invoiceId}/void`, { method: "POST", body: { reason: reason.trim() } });
        notify({ title: t("invoices.actions.voided"), variant: "success" });
        router.refresh();
      }}
    >
      <TextField label={t("invoices.reason")} required maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />
    </FormDialog>
  );
}
