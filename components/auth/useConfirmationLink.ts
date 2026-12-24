"use client";

import { useState } from "react";

import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** Sends the link that confirms the address of the signed-in account. */
export const useConfirmationLink = (email: string) => {
  const { t } = useTranslation();
  const { notify } = useToast();
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    try {
      await apiRequest("/api/account/email/confirmation", { method: "POST" });
      notify({ title: t("account.linkSent", { email }), variant: "success" });
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setSending(false);
    }
  };
  return { sending, send };
};
