import { Button, ButtonLink } from "@/components/ui/Button";
import type { Translate } from "@/lib/i18n/core";
import { listHref, type PageInfo, type SearchParams } from "@/lib/lists";

type PaginationProps = { info: PageInfo; basePath: string; params: SearchParams; t: Translate };

/** "21–40 of 124" with previous and next; hidden while everything fits on one page. */
export const Pagination = ({ info: { page, pageSize, pageCount, total }, basePath, params, t }: PaginationProps) => {
  if (total <= pageSize && page === 1) return null;
  const href = (target: number) => listHref(basePath, params, { page: target > 1 ? target : null });
  const from = Math.min(total, (page - 1) * pageSize + 1);
  return (
    <nav aria-label={t("lists.pagination")} className="flex flex-wrap items-center justify-between gap-3 px-1 pt-4">
      <p className="text-sm text-muted tabular-nums">{t("lists.range", { from, to: Math.min(total, page * pageSize), total })}</p>
      <div className="flex gap-2">
        {page > 1 ? (
          <ButtonLink variant="secondary" size="sm" href={href(Math.min(page - 1, pageCount))}>
            {t("lists.previous")}
          </ButtonLink>
        ) : (
          <Button variant="secondary" size="sm" disabled>
            {t("lists.previous")}
          </Button>
        )}
        {page < pageCount ? (
          <ButtonLink variant="secondary" size="sm" href={href(page + 1)}>
            {t("lists.next")}
          </ButtonLink>
        ) : (
          <Button variant="secondary" size="sm" disabled>
            {t("lists.next")}
          </Button>
        )}
      </div>
    </nav>
  );
};
