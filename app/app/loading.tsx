import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { getI18n } from "@/lib/i18n/server";

/** While any page of the app loads: its title and a card, where they will appear. */
export default async function AppLoading() {
  const { t } = await getI18n();
  return (
    <div role="status">
      <span className="sr-only">{t("common.loading")}</span>
      <Skeleton className="mb-2 h-8 w-48" />
      <Skeleton className="mb-6 h-4 w-72 max-w-full" />
      <Card className="flex flex-col gap-4 p-5">
        {["w-2/5", "w-full", "w-full", "w-full", "w-3/4"].map((width, index) => (
          <Skeleton key={index} className={`h-5 ${width}`} />
        ))}
      </Card>
    </div>
  );
}
