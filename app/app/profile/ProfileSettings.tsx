"use client";

import { useRouter } from "next/navigation";

import { AccountForm } from "@/components/auth/AccountForm";
import { TextField } from "@/components/ui/Field";
import { Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { nameError } from "@/lib/auth/validation";
import { useTranslation } from "@/lib/i18n";

export function ProfileSettings({ name }: { name: string }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  return (
    <Section>
      <SectionHeader title={t("account.profile")} />
      <SectionBody>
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
            <TextField label={t("account.name")} hint={t("account.nameHint")} name="name" defaultValue={name} autoComplete="name" maxLength={100} error={errors.name} />
          )}
        </AccountForm>
      </SectionBody>
    </Section>
  );
}
