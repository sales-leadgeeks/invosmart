"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Leaves } from "@/components/motion/Leaves";
import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { CheckboxField, SelectField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { Badge, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation, type Translate } from "@/lib/i18n";
import { REMINDER_CHANNELS, type ReminderChannel } from "@/lib/reminders/channels";

export type ReminderRuleView = { id: string; name: string; offsetDays: number; channels: ReminderChannel[]; enabled: boolean };
type RuleManagerProps = { workspaceId: string; rules: ReminderRuleView[]; canManage: boolean; available: Record<ReminderChannel, boolean> };

const describeOffset = (offsetDays: number, t: Translate): string => {
  if (offsetDays === 0) return t("reminders.onDueDate");
  if (Math.abs(offsetDays) === 1) return t(offsetDays < 0 ? "reminders.dayBefore" : "reminders.dayAfter");
  return t(offsetDays < 0 ? "reminders.daysBefore" : "reminders.daysAfter", { count: Math.abs(offsetDays) });
};

const RuleDialog = ({ rule, available, path, onClose }: { rule?: ReminderRuleView; available: RuleManagerProps["available"]; path: string; onClose: () => void }) => {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [days, setDays] = useState(String(Math.abs(rule?.offsetDays ?? 3)));
  const [direction, setDirection] = useState(rule && rule.offsetDays > 0 ? "after" : rule?.offsetDays === 0 ? "on" : "before");
  const [channels, setChannels] = useState<ReminderChannel[]>(rule?.channels ?? ["EMAIL"]);
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [errors, setErrors] = useState<{ days?: string; channels?: string }>({});

  return (
    <FormDialog
      open
      onClose={onClose}
      title={t(rule ? "reminders.editRule" : "reminders.addRule")}
      submitLabel={t("common.save")}
      onSubmit={async () => {
        const count = direction === "on" ? 0 : Number(days);
        const found = {
          ...(direction === "on" || (/^\d{1,3}$/.test(days) && count >= 1 && count <= 365) ? {} : { days: t("reminders.daysInvalid") }),
          ...(channels.length > 0 ? {} : { channels: t("reminders.channelRequired") }),
        };
        setErrors(found);
        if (Object.keys(found).length > 0) return false;
        const offsetDays = direction === "before" ? -count : count;
        const body = { name: describeOffset(offsetDays, t), offsetDays, channels, enabled };
        await apiRequest(rule ? `${path}/${rule.id}` : path, { method: rule ? "PATCH" : "POST", body });
        notify({ title: t("reminders.ruleSaved"), variant: "success" });
        router.refresh();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("reminders.when")} value={direction} onChange={(event) => setDirection(event.target.value)}>
          <option value="before">{t("reminders.before")}</option>
          <option value="on">{t("reminders.onDueDate")}</option>
          <option value="after">{t("reminders.after")}</option>
        </SelectField>
        {direction === "on" ? null : <TextField label={t("reminders.days")} inputMode="numeric" value={days} error={errors.days} onChange={(event) => setDays(event.target.value)} />}
      </div>
      <p className="text-sm text-muted">{t("reminders.timeHint")}</p>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">{t("reminders.channel")}</legend>
        {REMINDER_CHANNELS.map((channel) => (
          <CheckboxField
            key={channel}
            label={t(`reminders.channels.${channel}`)}
            hint={t(available[channel] ? `reminders.channelHints.${channel}` : channel === "SLACK" ? "reminders.reasons.slack_not_connected" : "reminders.reasons.not_configured")}
            disabled={!available[channel] && !channels.includes(channel)}
            checked={channels.includes(channel)}
            onChange={({ target }) => setChannels(target.checked ? [...channels, channel] : channels.filter((entry) => entry !== channel))}
          />
        ))}
        {errors.channels ? <p className="text-xs font-medium text-danger">{errors.channels}</p> : null}
      </fieldset>
      <CheckboxField label={t("reminders.enabled")} checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
    </FormDialog>
  );
};

export function RuleManager({ workspaceId, rules, canManage, available }: RuleManagerProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState<{ kind: "add" } | { kind: "edit" | "delete"; rule: ReminderRuleView } | null>(null);
  const [busy, setBusy] = useState(false);
  const path = `/api/workspaces/${workspaceId}/reminder-rules`;
  const close = () => setOpen(null);

  const remove = async (rule: ReminderRuleView) => {
    setBusy(true);
    try {
      await apiRequest(`${path}/${rule.id}`, { method: "DELETE" });
      notify({ title: t("reminders.ruleDeleted"), variant: "success" });
      close();
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section>
      <SectionHeader
        title={t("reminders.rules")}
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setOpen({ kind: "add" })}>
              {t("reminders.addRule")}
            </Button>
          ) : null
        }
      />
      {rules.length === 0 ? (
        <SectionBody className="text-sm text-muted">{t("reminders.noRules")}</SectionBody>
      ) : (
        <ul className="divide-y divide-line">
          {rules.map((rule) => (
            <li key={rule.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {describeOffset(rule.offsetDays, t)}
                  {rule.enabled ? null : <Badge>{t("webhooks.off")}</Badge>}
                </p>
                <p className="text-muted">{rule.channels.map((channel) => t(`reminders.channels.${channel}`)).join(", ")}</p>
              </div>
              {canManage ? (
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" className="px-2!" aria-label={t("reminders.editNamed", { name: describeOffset(rule.offsetDays, t) })} onClick={() => setOpen({ kind: "edit", rule })}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button size="sm" variant="ghost" className="px-2! text-danger!" aria-label={t("reminders.deleteNamed", { name: describeOffset(rule.offsetDays, t) })} onClick={() => setOpen({ kind: "delete", rule })}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Leaves>
        {open?.kind === "add" || open?.kind === "edit" ? (
          <RuleDialog path={path} available={available} rule={open.kind === "edit" ? open.rule : undefined} onClose={close} />
        ) : null}
      </Leaves>
      <ConfirmActionDialog
        open={open?.kind === "delete"}
        title={t("reminders.deleteTitle")}
        description={t("reminders.deleteDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={close}
        onConfirm={() => {
          if (open?.kind === "delete") void remove(open.rule);
        }}
      />
    </Section>
  );
}
