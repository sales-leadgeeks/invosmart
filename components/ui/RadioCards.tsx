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
    <legend className="type-label mb-1.5">{legend}</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            "field flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors duration-press has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-ink",
            value === option.value ? "chosen" : "hover:border-primary-ink",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="mt-1 size-4 shrink-0 accent-[rgb(var(--color-primary-ink))]"
          />
          <span className="min-w-0">
            <span className="flex items-center gap-2 font-medium">{option.label}</span>
            {option.description ? <span className="type-label">{option.description}</span> : null}
          </span>
        </label>
      ))}
    </div>
  </fieldset>
);
