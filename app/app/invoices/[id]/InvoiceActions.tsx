"use client";

import { CreditCard, Download, LayoutTemplate, Mail, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { SendEmailDialog } from "@/components/invoices/SendEmailDialog";
import { CheckoutDialog, type PaymentProvider } from "@/components/payments/CheckoutDialog";
import { SnapScript } from "@/components/payments/snap";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { menuItemClass, Popover } from "@/components/ui/Popover";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import type { InvoiceStatusValue } from "@/lib/schemas";
import { trackEvent } from "@/lib/telemetry";

type InvoiceActionsProps = {
  invoice: { id: string; number: string; client: string; status: InvoiceStatusValue; recipientEmail: string };
  providers: PaymentProvider[];
  canWrite: boolean;
};

type OpenDialog = "email" | "pay" | "issue" | "paid" | "delete" | "template" | null;

export function InvoiceActions({ invoice, providers, canWrite }: InvoiceActionsProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [busy, setBusy] = useState(false);
  const [templateName, setTemplateName] = useState(invoice.client);
  const close = () => setDialog(null);
  const isDraft = invoice.status === "DRAFT";
  const isOpen = ["SENT", "UNPAID", "OVERDUE"].includes(invoice.status);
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

  const setStatus = (status: InvoiceStatusValue, message: string) =>
    run(async () => {
      await apiRequest(`/api/invoices/${invoice.id}`, { method: "PATCH", body: { status } });
      trackEvent("invoice_status_updated", { status });
    }, message);

  const saveTemplate = (event: FormEvent) => {
    event.preventDefault();
    void run(
      () => apiRequest("/api/invoices/templates", { method: "POST", body: { name: templateName.trim(), invoiceId: invoice.id } }),
      t("invoices.actions.templateSaved"),
    );
  };

  if (!canWrite) {
    return (
      <a href={pdf} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium hover:bg-raised">
        <Download className="size-4" aria-hidden />
        PDF
      </a>
    );
  }

  return (
    <>
      {isOpen && providers.length > 0 ? (
        <Button icon={<CreditCard className="size-4" aria-hidden />} onClick={() => setDialog("pay")}>
          {t("invoices.actions.takePayment")}
        </Button>
      ) : null}
      <Button variant={isDraft ? "primary" : "secondary"} icon={<Mail className="size-4" aria-hidden />} onClick={() => setDialog("email")}>
        {t("invoices.actions.sendEmail")}
      </Button>
      {isDraft ? (
        <Button variant="secondary" onClick={() => setDialog("issue")}>
          {t("invoices.actions.markSent")}
        </Button>
      ) : null}
      {isOpen ? (
        <Button variant="secondary" onClick={() => setDialog("paid")}>
          {t("invoices.actions.markPaid")}
        </Button>
      ) : null}
      <ButtonLink href={`/app/invoices/${invoice.id}/edit`} variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>
        {t("common.edit")}
      </ButtonLink>
      <Popover
        label={t("invoices.actions.more")}
        trigger={<MoreHorizontal className="size-5" aria-hidden />}
        triggerClassName="border border-line px-2.5"
      >
        {(closeMenu) => (
          <ul>
            <li>
              <a href={pdf} target="_blank" rel="noreferrer" onClick={closeMenu} className={menuItemClass}>
                <Download className="size-4" aria-hidden />
                {t("invoices.actions.downloadPdf")}
              </a>
            </li>
            <li>
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  closeMenu();
                  setDialog("template");
                }}
              >
                <LayoutTemplate className="size-4" aria-hidden />
                {t("invoices.actions.saveTemplate")}
              </button>
            </li>
            <li>
              <button
                type="button"
                className={`${menuItemClass} text-danger`}
                onClick={() => {
                  closeMenu();
                  setDialog("delete");
                }}
              >
                <Trash2 className="size-4" aria-hidden />
                {t("common.delete")}
              </button>
            </li>
          </ul>
        )}
      </Popover>

      {providers.includes("midtrans") && isOpen ? <SnapScript /> : null}
      <CheckoutDialog open={dialog === "pay"} invoiceId={invoice.id} providers={providers} onClose={close} />
      <SendEmailDialog
        open={dialog === "email"}
        invoiceId={invoice.id}
        defaultEmail={invoice.recipientEmail}
        onClose={close}
        onSent={() => {
          notify({ title: t("invoices.send.sent"), variant: "success" });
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
        onConfirm={() => void setStatus("SENT", t("invoices.actions.statusUpdated"))}
      />
      <ConfirmActionDialog
        open={dialog === "paid"}
        title={t("invoices.actions.markPaid")}
        description={t("invoices.actions.markPaidDescription")}
        confirmLabel={t("invoices.actions.markPaid")}
        loading={busy}
        onClose={close}
        onConfirm={() => void setStatus("PAID", t("invoices.actions.statusUpdated"))}
      />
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
              router.push("/app/dashboard");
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
