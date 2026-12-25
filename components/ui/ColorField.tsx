"use client";

import { DEFAULT_THEME, normalizeHex } from "@/lib/theme/colors";

import { TextField } from "./Field";

type ColorFieldProps = {
  label: string;
  /** Names the text box next to the picker. */
  codeLabel: string;
  hint?: string;
  error?: string | null;
  value: string;
  onChange: (value: string) => void;
};

/** A color picker with the hex code next to it, for a color someone already has. */
export const ColorField = ({ label, codeLabel, hint, error, value, onChange }: ColorFieldProps) => (
  <div className="flex w-full items-start gap-3">
    <label className="type-label flex shrink-0 flex-col gap-0.5 rounded-sm border border-edge bg-surface px-3 pt-1.5">
      {label}
      <input
        type="color"
        value={normalizeHex(value, DEFAULT_THEME.primary)}
        onChange={(event) => onChange(event.target.value)}
        className="mb-1.5 h-[26px] w-16 cursor-pointer bg-transparent"
      />
    </label>
    <TextField
      label={codeLabel}
      hint={hint}
      error={error}
      value={value}
      maxLength={7}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      className="flex-1"
      controlClassName="font-mono"
    />
  </div>
);
