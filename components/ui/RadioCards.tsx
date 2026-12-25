import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type RadioCardsProps<Value extends string> = {
  legend: ReactNode;
  name: string;
  value: Value;
  onChange: (value: Value) => void;
  options: Array<{ value: Value; label: ReactNode; description?: ReactNode }>;
};

/** One choice out of a few, each with room for an explanation. */
export const RadioCards = <Value extends string>({ legend, name, value, onChange, options }: RadioCardsProps<Value>) => (
  <fieldset>
    <legend className="mb-2 text-sm font-medium">{legend}</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-xl border bg-surface px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-ink",
            value === option.value ? "border-primary-ink" : "border-line hover:border-muted/60",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="mt-1 size-4 shrink-0 accent-[rgb(var(--color-primary-fill))]"
          />
          <span className="min-w-0">
            <span className="flex items-center gap-2 font-medium">{option.label}</span>
            {option.description ? <span className="text-sm text-muted">{option.description}</span> : null}
          </span>
        </label>
      ))}
    </div>
  </fieldset>
);
