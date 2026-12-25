import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";

/** Also for documents of other workspaces: the answer must not tell the two apart. */
export default async function AppNotFound() {
  const { t } = await getI18n();
  return (
      <EmptyState
        titleAs="h1"
        className="border-b-0! pt-0!"
        title={t("notFound.title")}
        description={t("notFound.appDescription")}
        action={<ButtonLink href="/app/dashboard">{t("crash.dashboard")}</ButtonLink>}
      />
  );
}
