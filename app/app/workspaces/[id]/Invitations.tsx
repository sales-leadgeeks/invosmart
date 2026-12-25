"use client";

import type { WorkspaceRole } from "@prisma/client";
import { Copy, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { SelectField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { useCopy } from "@/hooks/useCopy";
import { ApiRequestError, apiRequest, describeError } from "@/lib/api/client";
import { emailError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

type InvitedRole = Exclude<WorkspaceRole, "OWNER">;
type Invitation = { id: string; email: string; role: WorkspaceRole; expiresAt: Date };
type InvitationsProps = {
  workspaceId: string;
  roles: readonly InvitedRole[];
  invitations: Invitation[];
  /** False when only people who already have an account can join (lib/auth/registration.ts). */
  admitsNewPeople: boolean;
};

/** Invitations nobody has accepted yet. Accepted ones are members. */
export function Invitations({ workspaceId, roles, invitations, admitsNewPeople }: InvitationsProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const copy = useCopy();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitedRole>("MEMBER");
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; link: string } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  // One moment for the whole visit, so an invitation does not expire on screen.
  const [now] = useState(() => Date.now());
  const base = `/api/workspaces/${workspaceId}/invitations`;

  const invite = async () => {
    const invalid = emailError(email, t);
    setError(invalid);
    if (invalid) return false;
    try {
      const { token } = await apiRequest<{ token: string }>(base, { method: "POST", body: { email, role } });
      setCreated({ email: email.trim(), link: `${window.location.origin}/app/workspace-invitations/accept?token=${encodeURIComponent(token)}` });
      setEmail("");
      router.refresh();
      return true;
    } catch (failure) {
      if (!(failure instanceof ApiRequestError) || failure.field !== "email") throw failure;
      setError(describeError(failure, t));
      return false;
    }
  };

  const revoke = async ({ id }: Invitation) => {
    setRevoking(id);
    try {
      await apiRequest(`${base}/${id}`, { method: "DELETE" });
      notify({ title: t("team.revoked"), variant: "success" });
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setRevoking(null);
    }
  };

  return (
    <Card>
      <CardHeader
        title={t("team.invitations")}
        description={t("team.invitationsDescription")}
        actions={
          <Button icon={<UserPlus className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
            {t("team.invite")}
          </Button>
        }
      />
      {admitsNewPeople ? null : <CardBody className="border-b border-line text-sm text-muted">{t("team.existingAccountsOnly")}</CardBody>}
      {invitations.length === 0 ? (
        <CardBody className="text-sm text-muted">{t("team.noInvitations")}</CardBody>
      ) : (
        <ul className="divide-y divide-line">
          {invitations.map((invitation) => (
            <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
              <div className="min-w-0">
                <p className="break-all font-medium">{invitation.email}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-muted">
                  {t(`team.roles.${invitation.role}`)}
                  {invitation.expiresAt.getTime() > now ? (
                    <span>{t("team.validUntil", { date: format.date(invitation.expiresAt) })}</span>
                  ) : (
                    <Badge tone="warning">{t("team.expired")}</Badge>
                  )}
                </p>
              </div>
              <Button
                variant="danger"
                size="sm"
                loading={revoking === invitation.id}
                aria-label={t("team.revokeNamed", { email: invitation.email })}
                onClick={() => void revoke(invitation)}
              >
                {t("team.revoke")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <FormDialog open={open} onClose={() => setOpen(false)} title={t("team.invite")} submitLabel={t("team.createLink")} onSubmit={invite}>
        <TextField label={t("common.email")} type="email" required maxLength={320} autoComplete="off" error={error} value={email} onChange={(event) => setEmail(event.target.value)} />
        <SelectField label={t("team.role")} hint={t(`team.roleHints.${role}`)} value={role} onChange={(event) => setRole(event.target.value as InvitedRole)}>
          {roles.map((value) => (
            <option key={value} value={value}>
              {t(`team.roles.${value}`)}
            </option>
          ))}
        </SelectField>
      </FormDialog>
      {created ? (
        <Dialog
          open
          onClose={() => setCreated(null)}
          title={t("team.linkTitle")}
          description={t("team.linkDescription", { email: created.email })}
          footer={<Button onClick={() => setCreated(null)}>{t("common.close")}</Button>}
        >
          <div className="flex flex-col gap-3">
            <code className="block break-all rounded-lg border border-line bg-bg p-3 text-sm">{created.link}</code>
            <Button variant="secondary" icon={<Copy className="size-4" aria-hidden />} onClick={() => void copy(created.link)}>
              {t("team.copyLink")}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </Card>
  );
}
