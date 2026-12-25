"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/cn";

export const controlClass = cn(
  "min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-text transition-colors",
  "placeholder:text-muted/80 hover:border-muted/60",
  "focus-visible:border-primary-ink focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary-ink",
  "aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted",
);

type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  /** Keeps the label for screen readers only, for example in table rows. */
  hideLabel?: boolean;
  optionalLabel?: string;
  className?: string;
};

type FieldIds = { id: string; describedBy: string | undefined; invalid: true | undefined };

/** Label, hint and error around one control, linked with aria-describedby. */
const FieldShell = ({
  label,
  hint,
  error,
  hideLabel,
  optionalLabel,
  className,
  id: givenId,
  children,
}: FieldProps & { id?: string; children: (ids: FieldIds) => ReactNode }) => {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className={cn("text-sm font-medium text-text", hideLabel && "sr-only")}>
        {label}
        {optionalLabel ? <span className="ml-1.5 font-normal text-muted">({optionalLabel})</span> : null}
      </label>
      {children({ id, describedBy, invalid: error ? true : undefined })}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
};

type ControlProps<Tag extends "input" | "select" | "textarea"> = FieldProps & Omit<ComponentProps<Tag>, "className"> & { controlClassName?: string };

export const TextField = ({ label, hint, error, hideLabel, optionalLabel, className, controlClassName, id, ...rest }: ControlProps<"input">) => (
  <FieldShell {...{ label, hint, error, hideLabel, optionalLabel, className, id }}>
    {(ids) => (
      <input {...rest} id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={cn(controlClass, controlClassName)} />
    )}
  </FieldShell>
);

export const SelectField = ({ label, hint, error, hideLabel, optionalLabel, className, controlClassName, id, children, ...rest }: ControlProps<"select">) => (
  <FieldShell {...{ label, hint, error, hideLabel, optionalLabel, className, id }}>
    {(ids) => (
      <select {...rest} id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={cn(controlClass, "pr-8", controlClassName)}>
        {children}
      </select>
    )}
  </FieldShell>
);

export const TextAreaField = ({ label, hint, error, hideLabel, optionalLabel, className, controlClassName, id, ...rest }: ControlProps<"textarea">) => (
  <FieldShell {...{ label, hint, error, hideLabel, optionalLabel, className, id }}>
    {(ids) => (
      <textarea rows={4} {...rest} id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={cn(controlClass, "resize-y", controlClassName)} />
    )}
  </FieldShell>
);

export const CheckboxField = ({ label, hint, className, id: givenId, ...rest }: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; hint?: ReactNode }) => {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <input
        {...rest}
        id={id}
        type="checkbox"
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5 size-5 shrink-0 accent-[rgb(var(--color-primary-fill))]"
      />
      <div>
        <label htmlFor={id} className="text-sm font-medium text-text">
          {label}
        </label>
        {hint ? (
          <p id={`${id}-hint`} className="text-xs text-muted">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
};
