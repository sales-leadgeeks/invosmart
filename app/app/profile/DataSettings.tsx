"use client";

import { signOut } from "next-auth/react";
import Link from "next/link";
import { useState } from "react";

import type { Identity } from "@/components/auth/ConfirmIdentityField";
import { IdentityDialog } from "@/components/auth/IdentityDialog";
import { Leaves } from "@/components/motion/Leaves";
import { Button, FileLink } from "@/components/ui/Button";
import { Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type Workspace = { id: string; name: string };
type DataSettingsProps = { identity: Identity; shared: Workspace[]; alone: Workspace[]; recordYears: number };

/** Download everything about the person, and delete the account. */
export function DataSettings({ identity, shared, alone, recordYears }: DataSettingsProps) {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);
  const names = (workspaces: Workspace[]) => workspaces.map(({ name }) => name).join(", ");

  return (
    <Section>
      <SectionHeader title={t("dataControls.dataTitle")} description={t("dataControls.accountExport")} />
      <SectionBody>
        <FileLink href="/api/account/export">{t("dataControls.accountExportAction")}</FileLink>
      </SectionBody>
      <SectionBody className="flex flex-col items-start gap-3 border-t border-line text-sm">
        <h3 className="text-base font-medium">{t("dataControls.deleteTitle")}</h3>
        <p className="text-muted">{t("dataControls.deleteDescription")}</p>
        {shared.length > 0 ? (
          <Notice tone="warning">
            {t("dataControls.deleteBlocked", { names: names(shared) })}{" "}
            <Link href="/app/workspaces" className="font-medium underline">
              {t("nav.team")}
            </Link>
          </Notice>
        ) : (
          <>
            {alone.length > 0 ? <p className="text-muted">{t("dataControls.deleteCloses", { names: names(alone), years: recordYears })}</p> : null}
            <Button variant="danger" onClick={() => setDeleting(true)}>
              {t("dataControls.deleteAction")}
            </Button>
          </>
        )}
      </SectionBody>
      <Leaves>
        {deleting ? (
          <IdentityDialog
            identity={identity}
            title={t("dataControls.deleteConfirm")}
            description={t("dataControls.closeConfirmDescription")}
            submitLabel={t("dataControls.deleteAction")}
            onClose={() => setDeleting(false)}
            onConfirm={async (confirm) => {
              await apiRequest("/api/account", { method: "DELETE", body: { confirm } });
              await signOut({ callbackUrl: "/auth/login?notice=account-deleted" });
            }}
          />
        ) : null}
      </Leaves>
    </Section>
  );
}
