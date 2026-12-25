import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Section";
import type { Translate } from "@/lib/i18n/core";

/** A search or filter that leaves nothing. `href` is the list without them. */
export const NoResults = ({ t, href }: { t: Translate; href: string }) => (
  <EmptyState
    title={t("lists.noResults")}
    description={t("lists.noResultsDescription")}
    action={
      <ButtonLink href={href} variant="secondary" prefetch={false}>
        {t("lists.clearFilters")}
      </ButtonLink>
    }
  />
);
