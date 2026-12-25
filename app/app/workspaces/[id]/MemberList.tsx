"use client";

import type { WorkspaceRole } from "@prisma/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { SelectField } from "@/components/ui/Field";
import { Section, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type Member = { id: string; role: WorkspaceRole; user: { id: string; name: string | null; email: string } };

type MemberListProps = {
  workspaceId: string;
  /** Roles the reader may give to someone. */
  roles: readonly WorkspaceRole[];
  canManage: boolean;
  userId: string;
  members: Member[];
};

const nameOf = ({ user }: Member) => user.name || user.email;

export function MemberList({ workspaceId, roles, canManage, userId, members }: MemberListProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);

  const send = async (member: Member, options: { method: "PATCH" | "DELETE"; body?: unknown }, done: "team.roleChanged" | "team.removed") => {
    setBusy(true);
    try {
      await apiRequest(`/api/workspaces/${workspaceId}/members/${member.id}`, options);
      notify({ title: t(done, { name: nameOf(member) }), variant: "success" });
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  return (
    <Section>
      <SectionHeader title={t("team.members")} />
      <ul className="divide-y divide-line">
        {members.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className="break-words font-medium">{nameOf(member)}</p>
              {member.user.name ? <p className="break-all text-muted">{member.user.email}</p> : null}
            </div>
            {canManage && member.role !== "OWNER" && member.user.id !== userId ? (
              <div className="flex items-center gap-2">
                <SelectField
                  hideLabel
                  label={t("team.roleOf", { name: nameOf(member) })}
                  value={member.role}
                  disabled={busy}
                  onChange={(event) => void send(member, { method: "PATCH", body: { role: event.target.value } }, "team.roleChanged")}
                >
                  {(roles.includes(member.role) ? roles : [member.role, ...roles]).map((role) => (
                    <option key={role} value={role}>
                      {t(`team.roles.${role}`)}
                    </option>
                  ))}
                </SelectField>
                <Button variant="danger" aria-label={t("team.removeNamed", { name: nameOf(member) })} onClick={() => setRemoving(member)}>
                  {t("team.remove")}
                </Button>
              </div>
            ) : (
              <span className="text-muted">{t(`team.roles.${member.role}`)}</span>
            )}
          </li>
        ))}
      </ul>
      <ConfirmActionDialog
        open={removing !== null}
        title={t("team.removeTitle")}
        description={removing ? t("team.removeDescription", { name: nameOf(removing) }) : ""}
        confirmLabel={t("team.remove")}
        confirmTone="destructive"
        loading={busy}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void send(removing, { method: "DELETE" }, "team.removed");
        }}
      />
    </Section>
  );
}
