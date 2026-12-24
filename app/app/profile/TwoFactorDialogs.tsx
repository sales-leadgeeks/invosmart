"use client";

import { Copy, Download } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export type Setup = { secret: string; qrCode: string };

type ScanDialogProps = { setup: Setup; onClose: () => void; onEnabled: (recoveryCodes: string[]) => void };

/** Shows the secret and turns two-factor on with the first code from the app. */
export function ScanDialog({ setup, onClose, onEnabled }: ScanDialogProps) {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  return (
    <FormDialog
      open
      onClose={onClose}
      title={t("account.twoFactor.scanTitle")}
      description={t("account.twoFactor.scan")}
      submitLabel={t("account.twoFactor.turnOn")}
      onSubmit={async () => {
        const { recoveryCodes } = await apiRequest<{ recoveryCodes: string[] }>("/api/account/two-factor", { method: "PUT", body: { code: code.replace(/\s/g, "") } });
        onEnabled(recoveryCodes);
        return false;
      }}
    >
      <Image src={setup.qrCode} alt={t("account.twoFactor.qrLabel")} width={192} height={192} unoptimized className="self-center rounded-lg bg-white" />
      <div className="text-sm">
        <p className="text-muted">{t("account.twoFactor.manual")}</p>
        <p className="mt-1 font-mono">{setup.secret.match(/.{1,4}/g)?.join(" ")}</p>
      </div>
      <TextField
        label={t("account.twoFactor.code")}
        required
        autoComplete="one-time-code"
        inputMode="numeric"
        maxLength={7}
        controlClassName="font-mono tracking-widest"
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
    </FormDialog>
  );
}

export function RecoveryCodesDialog({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const text = codes.join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      notify({ title: t("common.copied"), variant: "success" });
    } catch {
      notify({ title: t("common.unexpectedError"), variant: "error" });
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t("account.twoFactor.codesTitle")}
      description={t("account.twoFactor.codesDescription")}
      footer={<Button onClick={onClose}>{t("account.twoFactor.codesSaved")}</Button>}
    >
      <ul className="grid gap-x-6 gap-y-1.5 rounded-lg border border-line bg-raised p-4 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon={<Copy className="size-4" aria-hidden />} onClick={() => void copy()}>
          {t("account.twoFactor.copyCodes")}
        </Button>
        <a
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(`InvoSmart\n\n${text}\n`)}`}
          download="invosmart-recovery-codes.txt"
          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:bg-raised"
        >
          <Download className="size-4" aria-hidden />
          {t("account.twoFactor.downloadCodes")}
        </a>
      </div>
    </Dialog>
  );
}
