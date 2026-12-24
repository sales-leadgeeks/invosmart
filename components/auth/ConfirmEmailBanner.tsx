"use client";

import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Card";
import { useTranslation } from "@/lib/i18n";

import { useConfirmationLink } from "./useConfirmationLink";

export function ConfirmEmailBanner({ email }: { email: string }) {
  const { t } = useTranslation();
  const { sending, send } = useConfirmationLink(email);
  return (
    <Notice
      tone="warning"
      className="mb-5"
      action={
        <Button variant="secondary" size="sm" loading={sending} onClick={() => void send()}>
          {t("account.banner.send")}
        </Button>
      }
    >
      {t("account.banner.text", { email })}
    </Notice>
  );
}
