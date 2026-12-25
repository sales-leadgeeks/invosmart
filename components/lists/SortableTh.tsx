import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Th } from "@/components/ui/Table";
import { cn } from "@/lib/cn";
import { listHref, type ListQuery, type SearchParams } from "@/lib/lists";

type SortableThProps = {
  sort: string;
  query: Pick<ListQuery<string>, "sort" | "dir">;
  basePath: string;
  params: SearchParams;
  numeric?: boolean;
  className?: string;
  children: ReactNode;
};

/** Column header that links to the list sorted by it, or in the other direction. */
export const SortableTh = ({ sort, query, basePath, params, numeric, className, children }: SortableThProps) => {
  const active = query.sort === sort;
  const Icon = active ? (query.dir === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
  return (
    <Th numeric={numeric} className={className} aria-sort={active ? (query.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link
        href={listHref(basePath, params, { sort, dir: active && query.dir === "asc" ? "desc" : "asc", page: null })}
        scroll={false}
        className={cn("group inline-flex min-h-6 items-center gap-1 hover:text-text", active && "font-bold text-text", numeric && "flex-row-reverse")}
      >
        {children}
        <Icon className={cn("size-3.5 shrink-0", !active && "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")} aria-hidden />
      </Link>
    </Th>
  );
};
