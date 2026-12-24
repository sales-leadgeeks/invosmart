"use client";

import { Camera } from "lucide-react";
import { useId, useState, type ChangeEvent, type DragEvent } from "react";

import { Card, CardBody, Notice } from "@/components/ui/Card";
import type { ReceiptDraft } from "@/lib/ai/invoice-draft";
import { apiRequest, describeError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

const MAX_EDGE = 1_600;

/** Phone photos are far larger than the model needs; shrink them before upload. */
const toDataUrl = async (file: File): Promise<string> => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
};

/** Reads one receipt photo with AI and hands the result to the caller. */
export function ReceiptUpload({ onScanned }: { onScanned: (draft: ReceiptDraft) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scan = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setScanning(true);
    let image: string;
    try {
      image = await toDataUrl(file);
    } catch {
      setError(t("receipts.scan.notAnImage"));
      setScanning(false);
      return;
    }
    try {
      onScanned(await apiRequest<ReceiptDraft>("/api/receipts/ai-scan", { method: "POST", body: { image } }));
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setScanning(false);
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    void scan(event.target.files?.[0]);
    event.target.value = "";
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    void scan(event.dataTransfer.files[0]);
  };

  return (
    <Card>
      <CardBody className="flex flex-col gap-4">
        <label
          htmlFor={id}
          onDrop={onDrop}
          onDragOver={(event) => event.preventDefault()}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-line px-6 py-10 text-center hover:border-primary-ink",
            "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-ink",
            scanning && "pointer-events-none opacity-70",
          )}
        >
          <Camera className="size-8 text-muted" aria-hidden />
          <span className="font-medium">{t(scanning ? "receipts.scan.scanning" : "receipts.scan.choose")}</span>
          <span className="text-sm text-muted">{t("receipts.scan.hint")}</span>
          <input id={id} type="file" accept="image/*" disabled={scanning} onChange={onChange} className="sr-only" />
        </label>
        <p className="text-sm text-muted">{t("receipts.scan.notStored")}</p>
        <p role="status" className="sr-only">
          {scanning ? t("receipts.scan.scanning") : ""}
        </p>
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </CardBody>
    </Card>
  );
}
