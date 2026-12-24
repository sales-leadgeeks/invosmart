"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Card";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { useHydrated } from "@/hooks/useHydrated";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type Decision = "ACCEPTED" | "DECLINED";

/** The client's answer. `revision` ties it to the version on the screen. */
export function QuoteAnswer({ quoteId, token, revision }: { quoteId: string; token: string; revision: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const hydrated = useHydrated();
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const decision: Decision = declining ? "DECLINED" : "ACCEPTED";
    if (!name.trim()) {
      setNameError(t("share.nameRequired"));
      return;
    }
    setBusy(true);
    setNameError(undefined);
    setError(null);
    try {
      await apiRequest("/api/share/quote-decision", {
        method: "POST",
        body: { quoteId, token, revision, decision, name: name.trim(), ...(declining ? { reason: reason.trim() || null } : {}) },
      });
      router.refresh();
    } catch (failure) {
      setError(describeError(failure, t));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate aria-label={t("share.answer")}>
      <fieldset disabled={!hydrated || busy} className="flex flex-col gap-4">
        <TextField label={t("share.yourName")} required maxLength={120} autoComplete="name" value={name} error={nameError} onChange={(event) => setName(event.target.value)} />
        {declining ? (
          <TextAreaField label={t("quotes.declineReason")} optionalLabel={t("common.optional")} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        ) : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <div className="flex flex-wrap justify-end gap-2">
          {declining ? (
            <>
              <Button variant="ghost" onClick={() => setDeclining(false)}>
                {t("common.back")}
              </Button>
              <Button type="submit" variant="danger" loading={busy}>
                {t("share.confirmDecline")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setDeclining(true)}>
                {t("share.decline")}
              </Button>
              <Button type="submit" loading={busy}>
                {t("share.accept")}
              </Button>
            </>
          )}
        </div>
      </fieldset>
    </form>
  );
}
