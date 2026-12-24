"use client";

import { useRouter } from "next/navigation";

import { AccountForm } from "@/components/auth/AccountForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { nameError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

export function ProfileSettings({ name }: { name: string }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  return (
    <Card>
      <CardHeader title={t("account.profile")} />
      <CardBody>
        <AccountForm
          fields={["name"]}
          submitLabel={t("common.save")}
          submitClassName="self-start"
          validate={(values) => ({ name: nameError(values.name, t) })}
          onSubmit={async (values) => {
            await apiRequest("/api/account", { method: "PATCH", body: { name: values.name.trim() } });
            notify({ title: t("account.saved"), variant: "success" });
            router.refresh();
          }}
        >
          {(errors) => (
            <TextField label={t("account.name")} hint={t("account.nameHint")} name="name" defaultValue={name} autoComplete="name" maxLength={200} error={errors.name} />
          )}
        </AccountForm>
      </CardBody>
    </Card>
  );
}
