"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { Identity } from "@/components/auth/ConfirmIdentityField";
import { IdentityDialog } from "@/components/auth/IdentityDialog";
import { Leaves } from "@/components/motion/Leaves";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Field";
import { Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type OwnerSettingsProps = {
  workspace: { id: string; name: string };
  identity: Identity;
  members: Array<{ id: string; name: string }>;
  recordYears: number;
};

/** What only the owner can do: hand the workspace over, or close it. */
export function OwnerSettings({ workspace, identity, members, recordYears }: OwnerSettingsProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState<"transfer" | "close" | null>(null);
  const [membershipId, setMembershipId] = useState(members[0]?.id ?? "");
  const path = `/api/workspaces/${workspace.id}`;
  const close = () => setOpen(null);

  return (
    <Section sunk>
      <SectionHeader title={t("dataControls.ownerTitle")} description={t("dataControls.ownerDescription")} />
      <SectionBody className="flex flex-col items-start gap-3 text-sm">
        {members.length === 0 ? <p className="text-muted">{t("dataControls.noMembers")}</p> : null}
        <Button variant="secondary" disabled={members.length === 0} onClick={() => setOpen("transfer")}>
          {t("dataControls.transfer")}
        </Button>
      </SectionBody>
      <SectionBody className="flex flex-col items-start mt-5 gap-3 border-t border-line pt-5 text-sm">
        <h3 className="text-lg">{t("dataControls.closeTitle")}</h3>
        <p className="text-muted">{t("dataControls.closeDescription", { years: recordYears })}</p>
        <Button variant="danger" onClick={() => setOpen("close")}>
          {t("dataControls.closeAction")}
        </Button>
      </SectionBody>
      <Leaves>
        {open === "transfer" ? (
          <IdentityDialog
            identity={identity}
            title={t("dataControls.transfer")}
            description={t("dataControls.transferDescription")}
            submitLabel={t("dataControls.transfer")}
            onClose={close}
            onConfirm={async (confirm) => {
              await apiRequest(`${path}/owner`, { method: "PUT", body: { membershipId, confirm } });
              notify({ title: t("dataControls.transferred"), variant: "success" });
              close();
              router.refresh();
            }}
          >
            <SelectField label={t("dataControls.newOwner")} value={membershipId} onChange={(event) => setMembershipId(event.target.value)}>
              {members.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
          </IdentityDialog>
        ) : null}
      </Leaves>
      <Leaves>
        {open === "close" ? (
          <IdentityDialog
            identity={identity}
            title={t("dataControls.closeConfirm", { name: workspace.name })}
            description={t("dataControls.closeConfirmDescription")}
            submitLabel={t("dataControls.closeAction")}
            onClose={close}
            onConfirm={async (confirm) => {
              await apiRequest(path, { method: "DELETE", body: { confirm } });
              notify({ title: t("dataControls.closed"), variant: "success" });
              // The active workspace is another one now, so nothing on screen is valid any more.
              router.replace("/app/dashboard");
              router.refresh();
            }}
          />
        ) : null}
      </Leaves>
    </Section>
  );
}
