import { SharedPage } from "@/components/share/SharedDocument";
import { EmptyState } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";

/** For every signed link: wrong, expired, ended, or the document is gone. */
export default async function LinkNotFound() {
  const { t } = await getI18n();
  return (
    <SharedPage t={t}>
      <EmptyState titleAs="h1" className="border-b-0! pt-0!" title={t("share.invalidTitle")} description={t("share.invalidDescription")} />
    </SharedPage>
  );
}
