/** Search, sort and page of a list, shared by its page, its API and its export. */
export type SortDirection = "asc" | "desc";

export type ListQuery<Sort extends string> = { q: string; sort: Sort; dir: SortDirection; page: number; pageSize: number };

export type SearchParams = Record<string, string | string[] | undefined>;

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 100_000;

export const firstParam = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);

const positiveInteger = (value: string | undefined, fallback: number, max: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
};

/** Reads a query string leniently: anything unusable becomes the default. */
export const parseListQuery = <Sort extends string>(
  params: SearchParams,
  sorts: readonly Sort[],
  fallback: { sort: Sort; dir: SortDirection; pageSize?: number },
): ListQuery<Sort> => {
  const sort = firstParam(params.sort) as Sort | undefined;
  const dir = firstParam(params.dir);
  const known = sort !== undefined && sorts.includes(sort);
  return {
    q: (firstParam(params.q) ?? "").trim().slice(0, 200),
    sort: known ? sort : fallback.sort,
    dir: dir === "asc" || dir === "desc" ? dir : known && sort !== fallback.sort ? "asc" : fallback.dir,
    page: positiveInteger(firstParam(params.page), 1, MAX_PAGE),
    pageSize: positiveInteger(firstParam(params.pageSize), fallback.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE),
  };
};

export const pageWindow = ({ page, pageSize }: Pick<ListQuery<string>, "page" | "pageSize">) => ({ skip: (page - 1) * pageSize, take: pageSize });

export type PageInfo = { page: number; pageSize: number; total: number; pageCount: number };

export const pageInfo = ({ page, pageSize }: Pick<ListQuery<string>, "page" | "pageSize">, total: number): PageInfo => ({
  page,
  pageSize,
  total,
  pageCount: Math.max(1, Math.ceil(total / pageSize)),
});

/** Link to the same list with some parameters changed; empty values are left out. */
export const listHref = (basePath: string, params: SearchParams, changes: Record<string, string | number | null | undefined>): string => {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const first = firstParam(value);
    if (first && !(key in changes)) next.set(key, first);
  }
  for (const [key, value] of Object.entries(changes)) if (value !== null && value !== undefined && value !== "") next.set(key, String(value));
  const query = next.toString();
  return query ? `${basePath}?${query}` : basePath;
};
