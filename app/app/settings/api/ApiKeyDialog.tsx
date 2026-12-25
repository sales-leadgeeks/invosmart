"use client";

import { useState } from "react";

import { CheckboxField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { API_RESOURCES, DEFAULT_API_KEY_SCOPES, type ApiKeyScope } from "@/lib/api-scopes";
import { toCalendarDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";

type ApiKeyBody = { name: string; scopes: ApiKeyScope[]; expiresAt: string | null };

export function ApiKeyDialog({ onClose, onSave }: { onClose: () => void; onSave: (body: ApiKeyBody) => Promise<void> }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>([...DEFAULT_API_KEY_SCOPES]);
  const [error, setError] = useState<string>();
  const [today] = useState(() => toCalendarDate(new Date(), "UTC"));

  return (
    <FormDialog
      open
      size="md"
      onClose={onClose}
      title={t("api.create")}
      submitLabel={t("api.create")}
      onSubmit={async () => {
        setError(scopes.length > 0 ? undefined : t("api.scopesRequired"));
        if (scopes.length === 0) return false;
        await onSave({ name: name.trim(), scopes, expiresAt: expiry ? `${expiry}T23:59:59.999Z` : null });
        // The new key is shown next.
        return false;
      }}
    >
      <TextField label={t("api.name")} hint={t("api.nameHint")} required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
      <fieldset>
        <legend className="text-sm font-medium">{t("api.scopes")}</legend>
        <p className="mb-2 text-xs text-muted">{t("api.scopesHint")}</p>
        <ul className="divide-y divide-line">
          {API_RESOURCES.map((resource) => (
            <li key={resource} role="group" aria-label={t(`api.resources.${resource}`)} className="grid grid-cols-2 items-center gap-2 py-2 sm:grid-cols-[1fr_7rem_7rem]">
              <span className="col-span-2 text-sm sm:col-span-1">{t(`api.resources.${resource}`)}</span>
              {(["read", "write"] as const).map((access) => {
                const scope: ApiKeyScope = `${resource}:${access}`;
                return (
                  <CheckboxField
                    key={access}
                    label={t(`api.access.${access}`)}
                    checked={scopes.includes(scope)}
                    onChange={({ target }) => setScopes(target.checked ? [...scopes, scope] : scopes.filter((entry) => entry !== scope))}
                  />
                );
              })}
            </li>
          ))}
        </ul>
        {error ? (
          <p role="alert" className="mt-2 text-xs font-medium text-danger">
            {error}
          </p>
        ) : null}
      </fieldset>
      <TextField label={t("api.expiry")} hint={t("api.expiryHint")} optionalLabel={t("common.optional")} type="date" min={today} value={expiry} onChange={(event) => setExpiry(event.target.value)} />
    </FormDialog>
  );
}
