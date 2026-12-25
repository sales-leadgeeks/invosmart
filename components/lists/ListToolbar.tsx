"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { LoadingLine } from "@/components/layout/NavigationProgress";
import { Button } from "@/components/ui/Button";
import { controlClass } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

export type ListFilter =
  | { kind: "select"; name: string; label: string; options: Array<{ value: string; label: string }> }
  | { kind: "date"; name: string; label: string };

type ListToolbarProps = { searchLabel: string; filters?: ListFilter[]; children?: ReactNode };

/** Search box and filters that live in the URL, so a list can be reloaded, shared and exported. */
export function ListToolbar({ searchLabel, filters = [], children }: ListToolbarProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const applied = params.get("q") ?? "";
  const [search, setSearch] = useState(applied);
  const [typing, setTyping] = useState(false);
  // A link or the back button changed it: the box says the same as the list, unless somebody is writing in it.
  const [seen, setSeen] = useState(applied);
  if (seen !== applied) {
    setSeen(applied);
    if (!typing) setSearch(applied);
  }
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries({ ...changes, page: "" })) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    startTransition(() => router.replace(next.size > 0 ? `${pathname}?${next}` : pathname, { scroll: false }));
  };
  /** Leaving the box applies the text at once: later it could undo a click on a link. */
  const flush = () => {
    window.clearTimeout(timer.current);
    if (search.trim() !== applied) update({ q: search.trim() });
  };
  const searchFor = (value: string) => {
    setSearch(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => update({ q: value.trim() }), 300);
  };
  const [filtersOpen, setFiltersOpen] = useState(() => filters.some(({ name }) => params.get(name)));
  const active = Boolean(applied) || filters.some(({ name }) => params.get(name));

  return (
    <div role="search" aria-busy={pending} className="flex flex-wrap items-end gap-2 py-4">
      {pending ? <LoadingLine /> : null}
      <div className="relative min-w-52 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          aria-label={searchLabel}
          placeholder={searchLabel}
          maxLength={200}
          value={search}
          onChange={(event) => searchFor(event.target.value)}
          onFocus={() => setTyping(true)}
          onBlur={() => {
            setTyping(false);
            flush();
          }}
          className={cn(controlClass, "pl-9")}
        />
      </div>
      {filters.length > 0 ? (
        <Button
          variant="secondary"
          className="px-3! sm:hidden"
          aria-label={t("lists.filters")}
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
        </Button>
      ) : null}
      {filters.map((filter) => (
        <label key={filter.name} className={cn("type-label flex min-h-10 items-center gap-2 rounded-sm border border-edge bg-surface pl-3 has-focus-visible:outline-2 has-focus-visible:outline-primary-ink max-sm:grow", !filtersOpen && "max-sm:hidden")}>
          <span className="whitespace-nowrap">{filter.label}</span>
          {filter.kind === "select" ? (
            <select value={params.get(filter.name) ?? ""} onChange={(event) => update({ [filter.name]: event.target.value })} className="min-h-9 grow bg-transparent pr-2 text-sm text-text outline-none [&>option]:bg-slip">
              <option value="">{t("common.all")}</option>
              {filter.options.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <input type="date" value={params.get(filter.name) ?? ""} onChange={(event) => update({ [filter.name]: event.target.value })} className="min-h-9 grow bg-transparent pr-3 text-sm text-text outline-none" />
          )}
        </label>
      ))}
      {active ? (
        <Button
          variant="ghost"
          onClick={() => {
            window.clearTimeout(timer.current);
            setSearch("");
            update(Object.fromEntries(["q", ...filters.map(({ name }) => name)].map((name) => [name, ""])));
          }}
        >
          {t("lists.clearFilters")}
        </Button>
      ) : null}
      {children}
    </div>
  );
}
