"use client";

import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";

import { DocumentForm } from "@/components/documents/DocumentForm";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { useToast } from "@/context/ToastContext";
import { useOpenPage } from "@/hooks/useOpenPage";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type TemplateEditorProps = Pick<ComponentProps<typeof DocumentForm>, "initial" | "workspaceTaxes"> & { id?: string; name: string };

export function TemplateEditor({ id, name: initialName, initial, workspaceTaxes }: TemplateEditorProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const openPage = useOpenPage();
  const [name, setName] = useState(initialName);
  const [nameError, setNameError] = useState<string | null>(null);

  return (
    <DocumentForm
      initial={initial}
      workspaceTaxes={workspaceTaxes}
      cancelHref="/app/invoices/templates"
      validate={() => {
        setNameError(name.trim() ? null : t("templates.nameRequired"));
        return Boolean(name.trim());
      }}
      onSave={async (payload) => {
        await apiRequest(id ? `/api/invoices/templates/${id}` : "/api/invoices/templates", {
          method: id ? "PUT" : "POST",
          body: { ...payload, name: name.trim() },
        });
        notify({ title: t("templates.saved"), variant: "success" });
        openPage("/app/invoices/templates");
        router.refresh();
      }}
      fields={(touch) => (
        <TextField
          label={t("templates.name")}
          maxLength={200}
          value={name}
          error={nameError}
          onChange={(event) => {
            setName(event.target.value);
            touch();
          }}
        />
      )}
      actions={(busy) => (
        <Button type="submit" value="save" loading={busy !== null}>
          {t("templates.save")}
        </Button>
      )}
    />
  );
}
