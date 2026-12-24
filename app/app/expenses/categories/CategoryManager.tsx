"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Card";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { TextField } from "@/components/ui/Field";
import { FormDialog } from "@/components/ui/FormDialog";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

type Category = { id: string; name: string; isDefault: boolean; archived: boolean; expenses: number };

const BASE = "/api/expenses/categories";

export function CategoryManager({ categories }: { categories: Category[] }) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  /** The category being renamed, or "new". */
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);

  const done = (title: string) => {
    notify({ title, variant: "success" });
    router.refresh();
  };
  const run = async (action: () => Promise<unknown>, title: string) => {
    setBusy(true);
    try {
      await action();
      done(title);
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };
  const open = (target: Category | "new") => {
    setName(target === "new" ? "" : target.name);
    setEditing(target);
  };

  return (
    <Card>
      <Table label={t("expenses.categoryPage.title")}>
        <thead>
          <tr>
            <Th>{t("expenses.category")}</Th>
            <Th numeric>{t("expenses.categoryPage.expenses")}</Th>
            <Th>
              <span className="sr-only">{t("common.actions")}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {categories.map((category) => (
            <Tr key={category.id}>
              <Td>
                <span className={category.archived ? "text-muted" : "font-medium"}>{category.name}</span>
                {category.archived ? <Badge className="ml-2">{t("expenses.categoryPage.archived")}</Badge> : null}
              </Td>
              <Td numeric>{format.number(category.expenses)}</Td>
              <Td className="text-right">
                <div className="flex justify-end gap-1">
                  {category.isDefault ? null : (
                    <Button variant="ghost" size="sm" disabled={busy} aria-label={t("expenses.categoryPage.renameNamed", { name: category.name })} onClick={() => open(category)}>
                      {t("expenses.categoryPage.rename")}
                    </Button>
                  )}
                  {category.isDefault || category.expenses > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={t(category.archived ? "expenses.categoryPage.restoreNamed" : "expenses.categoryPage.archiveNamed", { name: category.name })}
                      onClick={() =>
                        void run(
                          () => apiRequest(`${BASE}/${category.id}`, { method: "PATCH", body: { archived: !category.archived } }),
                          t("expenses.categoryPage.saved"),
                        )
                      }
                    >
                      {t(category.archived ? "expenses.categoryPage.restore" : "expenses.categoryPage.archive")}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" disabled={busy} aria-label={t("expenses.categoryPage.deleteNamed", { name: category.name })} onClick={() => setRemoving(category)}>
                      {t("common.delete")}
                    </Button>
                  )}
                </div>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <div className="border-t border-line px-4 py-3 sm:px-5">
        <Button variant="secondary" icon={<Plus className="size-4" aria-hidden />} onClick={() => open("new")}>
          {t("expenses.categoryPage.add")}
        </Button>
      </div>

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? t("expenses.categoryPage.add") : t("expenses.categoryPage.renameNamed", { name: editing?.name ?? "" })}
        submitLabel={t("common.save")}
        size="sm"
        onSubmit={async () => {
          if (!editing) return;
          await apiRequest(editing === "new" ? BASE : `${BASE}/${editing.id}`, { method: editing === "new" ? "POST" : "PATCH", body: { name: name.trim() } });
          done(t("expenses.categoryPage.saved"));
        }}
      >
        <TextField label={t("expenses.categoryPage.name")} required maxLength={60} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
      </FormDialog>
      <ConfirmActionDialog
        open={removing !== null}
        title={t("expenses.categoryPage.deleteTitle", { name: removing?.name ?? "" })}
        description={t("expenses.categoryPage.deleteDescription")}
        confirmLabel={t("common.delete")}
        confirmTone="destructive"
        loading={busy}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          void run(() => apiRequest(`${BASE}/${removing.id}`, { method: "DELETE" }), t("expenses.categoryPage.deleted")).then(() => setRemoving(null));
        }}
      />
    </Card>
  );
}
