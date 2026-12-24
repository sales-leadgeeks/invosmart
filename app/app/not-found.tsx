import { ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState } from "@/components/ui/Card";
import { getI18n } from "@/lib/i18n/server";

/** Also for documents of other workspaces: the answer must not tell the two apart. */
export default async function AppNotFound() {
  const { t } = await getI18n();
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState
        titleAs="h1"
        title={t("notFound.title")}
        description={t("notFound.appDescription")}
        action={<ButtonLink href="/app/dashboard">{t("crash.dashboard")}</ButtonLink>}
      />
    </Card>
  );
}
