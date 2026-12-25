"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { cellClass, cellControlClass } from "@/components/ui/Field";
import { apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

export type ClientOption = { id: string; name: string; email: string | null; currency: string };

type ClientComboboxProps = {
  value: string;
  clientId: string | null;
  error?: string | null;
  hint?: string;
  optionalLabel?: string;
  /** `client` is null while the text does not name a saved client. */
  onChange: (name: string, client: ClientOption | null) => void;
};

/** Text field with suggestions from the client directory. Free text is allowed. */
export function ClientCombobox({ value, clientId, error, hint, optionalLabel, onChange }: ClientComboboxProps) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<ClientOption[]>([]);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiRequest<{ items: ClientOption[] }>(`/api/clients?limit=8&q=${encodeURIComponent(clientId ? "" : value.trim())}`, {
        signal: controller.signal,
      })
        .then(({ items }) => {
          setOptions(items);
          setActive(-1);
        })
        .catch(() => undefined);
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, value, clientId]);

  const select = (option: ClientOption) => {
    onChange(option.name, option);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length > 0) {
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = active < 0 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length;
        setActive(next);
        listRef.current?.children[next]?.scrollIntoView?.({ block: "nearest" });
      }
    } else if (event.key === "Enter" && open && options[active]) {
      event.preventDefault();
      select(options[active]);
    } else if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };

  const expanded = open && options.length > 0;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className={cn(cellClass, "relative")}>
        <label htmlFor={id} className="type-label px-3 pt-1.5">
          {t("documents.client")}
          {optionalLabel ? <span className="ml-1.5 font-normal">({optionalLabel})</span> : null}
        </label>
        <input
          id={id}
          role="combobox"
          autoComplete="off"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${id}-option-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
          maxLength={200}
          value={value}
          onChange={(event) => {
            onChange(event.target.value, null);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className={cellControlClass}
        />
        {expanded ? (
          <ul
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            aria-label={t("documents.client")}
            className="slip opens absolute -inset-x-px top-full z-20 mt-1 max-h-64 overflow-y-auto py-1 shadow-slip"
            data-from="button"
          >
            {options.map((option, index) => (
              <li
                key={option.id}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={option.id === clientId}
                // Runs before the input's blur, which would close the list.
                onMouseDown={(event) => {
                  event.preventDefault();
                  select(option);
                }}
                onMouseEnter={() => setActive(index)}
                className={cn("cursor-pointer px-3 py-1.5", index === active && "bg-overlay/10 outline-2 -outline-offset-2 outline-primary-ink")}
              >
                <span className="block truncate font-medium">{option.name}</span>
                {option.email ? <span className="block truncate type-label">{option.email}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="type-label">
        {clientId ? t("documents.clientLinked") : (hint ?? t("documents.clientHint"))}
      </p>
      {error ? (
        <p id={`${id}-error`} className="text-xs font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
