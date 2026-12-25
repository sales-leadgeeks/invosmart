"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export type SignIn = { id: string; at: string; ipAddress: string | null; provider: "credentials" | "google" };

export function SessionSettings({ signIns }: { signIns: SignIn[] }) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const endSessions = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/account/sessions", { method: "DELETE" });
      await signOut({ callbackUrl: "/auth/login?notice=signed-out" });
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
      setBusy(false);
    }
  };

  return (
    <Section>
      <SectionHeader title={t("account.sessions")} />
      {signIns.length > 0 ? (
        <Table label={t("account.recentSignIns")}>
          <thead>
            <tr>
              <Th>{t("account.recentSignIns")}</Th>
              <Th>{t("account.signInMethod")}</Th>
              <Th>{t("account.ipAddress")}</Th>
            </tr>
          </thead>
          <tbody>
            {signIns.map(({ id, at, ipAddress, provider }) => (
              <Tr key={id}>
                <Td className="whitespace-nowrap">{format.dateTime(at)}</Td>
                <Td>{t(`account.methods.${provider}`)}</Td>
                <Td className="break-all">{ipAddress ?? "–"}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <SectionBody className="text-sm text-muted">{t("account.noSignIns")}</SectionBody>
      )}
      <SectionBody className="border-t border-line">
        <Button variant="danger" onClick={() => setConfirming(true)}>
          {t("account.signOutEverywhere")}
        </Button>
      </SectionBody>
      <ConfirmActionDialog
        open={confirming}
        title={t("account.signOutEverywhere")}
        description={t("account.signOutEverywhereDescription")}
        confirmLabel={t("account.signOutEverywhere")}
        confirmTone="destructive"
        loading={busy}
        onConfirm={() => void endSessions()}
        onClose={() => setConfirming(false)}
      />
    </Section>
  );
}
