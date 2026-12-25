import { SharedPage } from "@/components/share/SharedDocument";
import { Card, EmptyState } from "@/components/ui/Card";
import { getI18n } from "@/lib/i18n/server";

/** For every signed link: wrong, expired, ended, or the document is gone. */
export default async function LinkNotFound() {
  const { t } = await getI18n();
  return (
    <SharedPage t={t}>
      <Card>
        <EmptyState titleAs="h1" title={t("share.invalidTitle")} description={t("share.invalidDescription")} />
      </Card>
    </SharedPage>
  );
}
