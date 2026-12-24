"use client";

import { CheckCircle2, Download, FileText, Link2, Mail, MoreHorizontal, Pencil, Trash2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { SendEmailDialog } from "@/components/invoices/SendEmailDialog";
import { Button, ButtonLink, FileLink } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { TextAreaField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { menuItemClass, Popover } from "@/components/ui/Popover";
import { useToast } from "@/context/ToastContext";
import { useCopy } from "@/hooks/useCopy";
import { apiRequest, describeError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import type { QuoteState } from "@/lib/quotes/service";

type QuoteActionsProps = {
  quote: {
    id: string;
    number: string;
    state: QuoteState;
    invoiceId: string | null;
    recipientEmail: string;
    /** The client's link; null for drafts and for members who cannot share it. */
    link: string | null;
  };
  canWrite: boolean;
};

type OpenDialog = "email" | "sent" | "accept" | "decline" | "delete" | null;

export function QuoteActions({ quote, canWrite }: QuoteActionsProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const copy = useCopy();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const close = () => setDialog(null);
  const path = `/api/quotes/${quote.id}`;
  const isDraft = quote.state === "DRAFT";
  const isOpen = quote.state === "SENT" || quote.state === "EXPIRED";

  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    try {
      await action();
      notify({ title: message, variant: "success" });
      close();
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };
  const convert = () =>
    run(async () => {
      const invoice = await apiRequest<{ id: string }>(`${path}/convert`, { method: "POST" });
      router.push(`/app/invoices/${invoice.id}`);
    }, t("quotes.converted"));

  if (!canWrite) return <FileLink href={`${path}/pdf`}>{t("invoices.actions.downloadPdf")}</FileLink>;

  const { link } = quote;
  return (
    <>
      {quote.state === "ACCEPTED" ? (
        quote.invoiceId ? (
          <ButtonLink href={`/app/invoices/${quote.invoiceId}`} icon={<FileText className="size-4" aria-hidden />}>
            {t("quotes.openInvoice")}
          </ButtonLink>
        ) : (
          <Button loading={busy} icon={<FileText className="size-4" aria-hidden />} onClick={() => void convert()}>
            {t("quotes.convert")}
          </Button>
        )
      ) : null}
      {isDraft || isOpen ? (
        <Button variant={isDraft ? "primary" : "secondary"} icon={<Mail className="size-4" aria-hidden />} onClick={() => setDialog("email")}>
          {t("invoices.actions.sendEmail")}
        </Button>
      ) : null}
      {isDraft ? (
        <Button variant="secondary" onClick={() => setDialog("sent")}>
          {t("invoices.actions.markSent")}
        </Button>
      ) : null}
      {link && isOpen ? (
        <Button variant="secondary" icon={<Link2 className="size-4" aria-hidden />} onClick={() => void copy(link)}>
          {t("share.copyLink")}
        </Button>
      ) : null}
      {quote.state === "ACCEPTED" ? null : (
        <ButtonLink href={`/app/quotes/${quote.id}/edit`} variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>
          {t("common.edit")}
        </ButtonLink>
      )}
      <Popover label={t("invoices.actions.more")} trigger={<MoreHorizontal className="size-5" aria-hidden />} triggerClassName="border border-line px-2.5">
        {(closeMenu) => (
          <ul>
            <li>
              <a href={`${path}/pdf`} target="_blank" rel="noreferrer" onClick={closeMenu} className={menuItemClass}>
                <Download className="size-4" aria-hidden />
                {t("invoices.actions.downloadPdf")}
              </a>
            </li>
            {isOpen
              ? ([
                  ["accept", CheckCircle2, "quotes.markAccepted"],
                  ["decline", XCircle, "quotes.markDeclined"],
                ] as const).map(([key, Icon, label]) => (
                  <li key={key}>
                    <button type="button" className={menuItemClass} onClick={() => { closeMenu(); setDialog(key); }}>
                      <Icon className="size-4" aria-hidden />
                      {t(label)}
                    </button>
                  </li>
                ))
              : null}
            {quote.state === "ACCEPTED" ? null : (
              <li>
                <button type="button" className={cn(menuItemClass, "text-danger")} onClick={() => { closeMenu(); setDialog("delete"); }}>
                  <Trash2 className="size-4" aria-hidden />
                  {t("common.delete")}
                </button>
              </li>
            )}
          </ul>
        )}
      </Popover>

      <SendEmailDialog
        open={dialog === "email"}
        path={`${path}/send-email`}
        title={t("quotes.sendTitle")}
        defaultEmail={quote.recipientEmail}
        onClose={close}
        onSent={() => {
          notify({ title: t("quotes.sent"), variant: "success" });
          router.refresh();
        }}
      />
      <ConfirmActionDialog
        open={dialog === "sent"}
        title={t("invoices.actions.markSent")}
        description={t("quotes.markSentDescription")}
        confirmLabel={t("invoices.actions.markSent")}
        loading={busy}
        onClose={close}
        onConfirm={() => void run(() => apiRequest(`${path}/status`, { method: "PATCH", body: { status: "SENT" } }), t("quotes.sent"))}
      />
      <ConfirmActionDialog
        open={dialog === "accept"}
        title={t("quotes.markAccepted")}
        description={t("quotes.markAcceptedDescription")}
        confirmLabel={t("quotes.markAccepted")}
        loading={busy}
        onClose={close}
        onConfirm={() => void run(() => apiRequest(`${path}/decision`, { method: "POST", body: { decision: "ACCEPTED" } }), t("quotes.answerSaved"))}
      />
      <FormDialog
        open={dialog === "decline"}
        onClose={close}
        title={t("quotes.markDeclined")}
        submitLabel={t("quotes.markDeclined")}
        onSubmit={async () => {
          await apiRequest(`${path}/decision`, { method: "POST", body: { decision: "DECLINED", reason: reason.trim() || null } });
          notify({ title: t("quotes.answerSaved"), variant: "success" });
          router.refresh();
        }}
      >
        <TextAreaField label={t("quotes.declineReason")} optionalLabel={t("common.optional")} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      </FormDialog>
      <ConfirmActionDialog
        open={dialog === "delete"}
        title={t("quotes.deleteTitle", { number: quote.number })}
        description={t("quotes.deleteDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={close}
        onConfirm={() =>
          void run(async () => {
            await apiRequest(path, { method: "DELETE" });
            router.push("/app/quotes");
          }, t("quotes.deleted"))
        }
      />
    </>
  );
}
