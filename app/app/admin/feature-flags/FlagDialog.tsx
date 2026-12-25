"use client";

import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { useToast } from "@/context/ToastContext";
import { apiRequest, ApiRequestError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export type EditableFlag = {
  id: string;
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  targetTenants: string[];
  targetUsers: string[];
};

const EMPTY: EditableFlag = { id: "", key: "", name: "", description: "", enabled: false, targetTenants: [], targetUsers: [] };

const toDraft = ({ targetTenants, targetUsers, ...flag }: EditableFlag) => ({ ...flag, tenants: targetTenants.join("\n"), users: targetUsers.join("\n") });

const lines = (value: string) => [...new Set(value.split(/[\s,]+/).filter(Boolean))];

/** Creates a flag, or changes the given one. */
export function FlagDialog({ flag }: { flag?: EditableFlag }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(flag ?? EMPTY));
  const [keyError, setKeyError] = useState<string | null>(null);

  const show = () => {
    setDraft(toDraft(flag ?? EMPTY));
    setKeyError(null);
    setOpen(true);
  };

  const submit = async () => {
    const { name, description, enabled } = draft;
    const body = { name, description, enabled, targetTenants: lines(draft.tenants), targetUsers: lines(draft.users) };
    try {
      await (flag
        ? apiRequest(`/api/admin/feature-flags/${flag.id}`, { method: "PATCH", body })
        : apiRequest("/api/admin/feature-flags", { method: "POST", body: { ...body, key: draft.key } }));
    } catch (failure) {
      if (!(failure instanceof ApiRequestError) || failure.field !== "key") throw failure;
      setKeyError(t("errors.FLAG_KEY_TAKEN"));
      return false;
    }
    notify({ title: t("operator.flags.saved"), variant: "success" });
    router.refresh();
    return true;
  };

  return (
    <>
      {flag ? (
        <Button variant="ghost" size="sm" className="px-2" aria-label={t("operator.flags.edit", { name: flag.name })} onClick={show}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      ) : (
        <Button icon={<Plus className="size-4" aria-hidden />} onClick={show}>
          {t("operator.flags.new")}
        </Button>
      )}
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title={flag ? t("operator.flags.edit", { name: flag.name }) : t("operator.flags.new")}
        submitLabel={t("operator.flags.save")}
        size="md"
        onSubmit={submit}
      >
        <TextField
          label={t("operator.flags.key")}
          hint={flag ? undefined : t("operator.flags.keyHint")}
          error={keyError}
          required
          disabled={Boolean(flag)}
          pattern="[a-z][a-z0-9_]{0,79}"
          title={t("operator.flags.keyHint")}
          value={draft.key}
          onChange={(event) => setDraft({ ...draft, key: event.target.value })}
        />
        <TextField label={t("common.name")} required maxLength={120} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        <TextField
          label={t("operator.flags.about")}
          optionalLabel={t("common.optional")}
          maxLength={500}
          value={draft.description}
          onChange={(event) => setDraft({ ...draft, description: event.target.value })}
        />
        <CheckboxField label={t("operator.flags.enabled")} checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextAreaField
            label={t("operator.flags.tenants")}
            optionalLabel={t("common.optional")}
            hint={t("operator.flags.targetsHint")}
            rows={3}
            value={draft.tenants}
            onChange={(event) => setDraft({ ...draft, tenants: event.target.value })}
          />
          <TextAreaField
            label={t("operator.flags.users")}
            optionalLabel={t("common.optional")}
            hint={t("operator.flags.targetsHint")}
            rows={3}
            value={draft.users}
            onChange={(event) => setDraft({ ...draft, users: event.target.value })}
          />
        </div>
      </FormDialog>
    </>
  );
}
