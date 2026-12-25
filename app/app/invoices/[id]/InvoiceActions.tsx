"use client";

import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { SendEmailDialog } from "@/components/invoices/SendEmailDialog";
import { Leaves } from "@/components/motion/Leaves";
import { CheckoutDialog, type PaymentProvider } from "@/components/payments/CheckoutDialog";
import { SnapScript } from "@/components/payments/snap";
import { Button, ButtonLink, FileLink } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { menuItemClass, Popover } from "@/components/ui/Popover";
import { useKeptFocus } from "@/components/ui/useKeptFocus";
import { useToast } from "@/context/ToastContext";
import { useOpenPage } from "@/hooks/useOpenPage";
import { apiRequest, describeError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { tearOff } from "@/lib/motion/tear";
import type { InvoiceStatusValue } from "@/lib/schemas";
import { trackEvent } from "@/lib/telemetry";

import { CreditNoteDialog, RecordPaymentDialog, VoidDialog } from "./MoneyDialogs";

type InvoiceActionsProps = {
  invoice: {
    id: string;
    number: string;
    client: string;
    status: InvoiceStatusValue;
    currency: string;
    /** Still to be paid. */
    balance: number;
    /** Total that no credit note covers yet. */
    creditable: number;
    /** Paid and credited so far. */
    settled: number;
    recipientEmail: string;
  };
  providers: PaymentProvider[];
  canWrite: boolean;
};

type OpenDialog = "email" | "pay" | "issue" | "payment" | "credit" | "void" | "delete" | "template" | null;

type MenuButtonProps = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean };

const MenuButton = ({ label, onSelect, danger, disabled }: MenuButtonProps) => (
  <li>
    <button type="button" disabled={disabled} className={cn(menuItemClass, danger && "text-danger")} onClick={onSelect}>
      {label}
    </button>
  </li>
);

export function InvoiceActions({ invoice, providers, canWrite }: InvoiceActionsProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const openPage = useOpenPage();
  useKeptFocus(invoice.status);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [busy, setBusy] = useState(false);
  const [templateName, setTemplateName] = useState(invoice.client);
  const close = () => setDialog(null);
  const isDraft = invoice.status === "DRAFT";
  const isOpen = ["SENT", "UNPAID", "OVERDUE"].includes(invoice.status);
  const canCredit = !isDraft && invoice.status !== "VOID" && invoice.creditable > 0;
  const pdf = `/api/invoices/${invoice.id}/pdf`;

  const run = async (action: () => Promise<unknown>, message: string, after?: () => void) => {
    setBusy(true);
    try {
      await action();
      notify({ title: message, variant: "success" });
      close();
      if (after) after();
      else router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const issue = () =>
    run(async () => {
      await apiRequest(`/api/invoices/${invoice.id}`, { method: "PATCH", body: { status: "SENT" } });
      trackEvent("invoice_status_updated", { status: "SENT" });
      tearOff();
    }, t("invoices.actions.statusUpdated"));

  const duplicate = async () => {
    setBusy(true);
    try {
      const copy = await apiRequest<{ id: string }>(`/api/invoices/${invoice.id}/duplicate`, { method: "POST" });
      notify({ title: t("invoices.actions.duplicated"), variant: "success" });
      openPage(`/app/invoices/${copy.id}/edit`);
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = (event: FormEvent) => {
    event.preventDefault();
    void run(
      () => apiRequest("/api/invoices/templates", { method: "POST", body: { name: templateName.trim(), invoiceId: invoice.id } }),
      t("invoices.actions.templateSaved"),
    );
  };

  if (!canWrite) {
    return <FileLink href={pdf}>{t("invoices.actions.downloadPdf")}</FileLink>;
  }

  return (
    <>
      {isOpen && providers.length > 0 ? (
        <Button onClick={() => setDialog("pay")}>
          {t("invoices.actions.takePayment")}
        </Button>
      ) : null}
      {invoice.status === "VOID" ? null : (
      <Button variant={isDraft ? "primary" : "secondary"} onClick={() => setDialog("email")}>
        {t("invoices.actions.sendEmail")}
      </Button>
      )}
      {isDraft ? (
        <Button variant="secondary" onClick={() => setDialog("issue")}>
          {t("invoices.actions.markSent")}
        </Button>
      ) : null}
      {isOpen && invoice.balance > 0 ? (
        <Button variant="secondary" onClick={() => setDialog("payment")}>
          {t("invoices.actions.recordPayment")}
        </Button>
      ) : null}
      {isDraft || isOpen ? (
        <ButtonLink href={`/app/invoices/${invoice.id}/edit`} variant="secondary">
          {t("common.edit")}
        </ButtonLink>
      ) : null}
      <Popover
        label={t("invoices.actions.more")}
        trigger={<MoreHorizontal className="size-5" aria-hidden />}
        triggerClassName="ls-card pill min-h-11 px-3!"
      >
        {(closeMenu) => (
          <ul>
            <li>
              <a href={pdf} target="_blank" rel="noreferrer" onClick={closeMenu} className={menuItemClass}>
                {t("invoices.actions.downloadPdf")}
              </a>
            </li>
            <MenuButton label={t("invoices.actions.duplicate")} disabled={busy} onSelect={() => { closeMenu(); void duplicate(); }} />
            <MenuButton label={t("invoices.actions.saveTemplate")} onSelect={() => { closeMenu(); setDialog("template"); }} />
            <MenuButton label={t("recurring.makeRecurring")} onSelect={() => { closeMenu(); openPage(`/app/invoices/recurring/new?invoice=${invoice.id}`); }} />
            {canCredit ? (
              <MenuButton label={t("invoices.actions.createCreditNote")} onSelect={() => { closeMenu(); setDialog("credit"); }} />
            ) : null}
            {isOpen && invoice.settled === 0 ? (
              <MenuButton danger label={t("invoices.actions.void")} onSelect={() => { closeMenu(); setDialog("void"); }} />
            ) : null}
            {isDraft ? (
              <MenuButton danger label={t("common.delete")} onSelect={() => { closeMenu(); setDialog("delete"); }} />
            ) : null}
          </ul>
        )}
      </Popover>

      {dialog === "pay" && providers.includes("midtrans") ? <SnapScript /> : null}
      <CheckoutDialog open={dialog === "pay"} invoiceId={invoice.id} providers={providers} onClose={close} />
      <SendEmailDialog
        open={dialog === "email"}
        path={`/api/invoices/${invoice.id}/send-email`}
        title={t("invoices.send.title")}
        defaultEmail={invoice.recipientEmail}
        onClose={close}
        onSent={() => {
          notify({ title: t("invoices.send.sent"), variant: "success" });
          if (isDraft) tearOff();
          router.refresh();
        }}
      />
      <ConfirmActionDialog
        open={dialog === "issue"}
        title={t("invoices.actions.markSent")}
        description={t("invoices.actions.markSentDescription")}
        confirmLabel={t("invoices.actions.markSent")}
        loading={busy}
        onClose={close}
        onConfirm={() => void issue()}
      />
      {/* Mounted per use, so the suggested amount is the current balance. */}
      <Leaves>
        {dialog === "payment" ? (
          <RecordPaymentDialog open onClose={close} invoiceId={invoice.id} currency={invoice.currency} max={invoice.balance} />
        ) : null}
      </Leaves>
      <Leaves>
        {dialog === "credit" ? (
          <CreditNoteDialog open onClose={close} invoiceId={invoice.id} currency={invoice.currency} max={invoice.creditable} />
        ) : null}
      </Leaves>
      <Leaves>
        {dialog === "void" ? <VoidDialog open onClose={close} invoiceId={invoice.id} number={invoice.number} /> : null}
      </Leaves>
      <ConfirmActionDialog
        open={dialog === "delete"}
        title={t("invoices.actions.deleteTitle", { number: invoice.number })}
        description={t("invoices.actions.deleteDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={close}
        onConfirm={() =>
          void run(
            () => apiRequest(`/api/invoices/${invoice.id}`, { method: "DELETE" }),
            t("invoices.actions.deleted"),
            () => {
              openPage("/app/invoices");
              router.refresh();
            },
          )
        }
      />
      <Dialog
        open={dialog === "template"}
        onClose={close}
        title={t("invoices.actions.saveTemplate")}
        description={t("invoices.actions.saveTemplateDescription")}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" form="save-template" loading={busy}>
              {t("common.save")}
            </Button>
          </>
        }
      >
        <form id="save-template" onSubmit={saveTemplate}>
          <TextField label={t("invoices.actions.templateName")} required maxLength={200} value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
        </form>
      </Dialog>
    </>
  );
}
