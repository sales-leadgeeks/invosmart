"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Badge, Section, SectionHeader, type Tone } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, ApiRequestError, describeError } from "@/lib/api/client";
import type { ActionView } from "@/lib/assistant/chat";
import { useTranslation } from "@/lib/i18n";
import type { PaymentMethod } from "@/lib/payments/methods";

const TONES: Record<Exclude<ActionView["status"], "PENDING">, Tone> = { RUNNING: "info", DONE: "success", FAILED: "danger", DISMISSED: "neutral", EXPIRED: "neutral" };

/** What would change, in the server's words, and the member's decision about it. */
export function ProposalCard({ action, onChange }: { action: ActionView; onChange: (action: ActionView) => void }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<"POST" | "DELETE" | null>(null);

  const decide = async (method: "POST" | "DELETE") => {
    setBusy(method);
    try {
      onChange(await apiRequest<ActionView>(`/api/assistant/actions/${action.id}`, { method }));
      // Lists that were visited before show the change.
      if (method === "POST") router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(null);
    }
  };

  const { status, errorCode, href } = action;
  return (
    <Section className="max-w-xl">
      <SectionHeader title={t(`assistant.kinds.${action.kind}`)} actions={status === "PENDING" ? null : <Badge tone={TONES[status]}>{t(`assistant.status.${status}`)}</Badge>} />
      <div className="flex flex-col gap-4">
        <dl>
          {action.facts.map(({ label, value }) => (
            <div key={label} className="grid grid-cols-[6.5rem_1fr] items-baseline gap-4 border-b border-line py-2 last:border-b-0 sm:grid-cols-[9rem_1fr]">
              <dt className="type-label">{t(`assistant.facts.${label}`)}</dt>
              <dd className="whitespace-pre-wrap break-words font-medium">{label === "method" ? t(`payments.methods.${value as PaymentMethod}`) : value}</dd>
            </div>
          ))}
        </dl>
        {status === "PENDING" ? (
          <div className="flex flex-wrap gap-2">
            <Button loading={busy === "POST"} disabled={busy !== null} onClick={() => void decide("POST")}>
              {t("assistant.confirm")}
            </Button>
            <Button variant="secondary" loading={busy === "DELETE"} disabled={busy !== null} onClick={() => void decide("DELETE")}>
              {t("assistant.cancel")}
            </Button>
          </div>
        ) : null}
        {errorCode ? <p className="text-sm text-danger">{describeError(new ApiRequestError(409, errorCode, errorCode), t)}</p> : null}
        {href ? (
          <Link href={href} className="self-start ink-link text-sm font-medium">
            {t("assistant.open")}
          </Link>
        ) : null}
      </div>
    </Section>
  );
}
