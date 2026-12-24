"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { CurrencyOptions } from "@/components/ui/CurrencyOptions";
import { SelectField, TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import { DEFAULT_CURRENCY } from "@/lib/money";

export function NewWorkspace() {
  const { t } = useTranslation();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [defaultCurrency, setDefaultCurrency] = useState(DEFAULT_CURRENCY);
  return (
    <>
      <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        {t("team.create")}
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("team.create")}
        description={t("team.createDescription")}
        submitLabel={t("team.create")}
        onSubmit={async () => {
          await apiRequest("/api/workspaces", { method: "POST", body: { name: name.trim(), defaultCurrency } });
          router.push("/app/dashboard");
          router.refresh();
        }}
      >
        <TextField label={t("workspaceSettings.name")} required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
        <SelectField label={t("workspaceSettings.currency")} hint={t("team.currencyHint")} value={defaultCurrency} onChange={(event) => setDefaultCurrency(event.target.value)}>
          <CurrencyOptions />
        </SelectField>
      </FormDialog>
    </>
  );
}
