"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/cn";

/** A control that stands alone, for example in a table row or a toolbar. */
export const controlClass = cn(
  "min-h-10 w-full rounded-sm border border-edge bg-surface px-3 py-2 text-sm text-text transition-colors duration-feedback",
  "placeholder:text-muted/75 hover:border-primary-ink",
  "focus-visible:border-primary-ink focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary-ink",
  "aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-overlay/8 disabled:text-muted",
);

/** A cell of a printed form: the label is inside, the frame belongs to both. */
export const cellClass = cn(
  "flex flex-col rounded-sm border border-edge bg-surface transition-colors duration-feedback hover:border-primary-ink",
  "has-focus-visible:border-primary-ink has-focus-visible:outline-2 has-focus-visible:outline-primary-ink",
  "has-aria-invalid:border-danger has-disabled:bg-overlay/8",
);
export const cellControlClass = cn(
  "min-h-8 w-full bg-transparent px-3 pb-1.5 pt-0 text-sm font-medium text-text outline-none",
  "placeholder:font-normal placeholder:text-muted/75 disabled:cursor-not-allowed disabled:text-muted",
);

type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  /** Keeps the label for screen readers only, for example in table rows. */
  hideLabel?: boolean;
  optionalLabel?: string;
  /** One cell in a row of them: on wide screens the row has a header, so the label is for screen readers there. */
  inRow?: boolean;
  className?: string;
};

type FieldIds = { id: string; describedBy: string | undefined; invalid: true | undefined; className: string };

/** Label, control, hint and error, linked with aria-describedby. */
const FieldShell = ({
  label,
  hint,
  error,
  hideLabel,
  optionalLabel,
  inRow,
  className,
  id: givenId,
  children,
}: FieldProps & { id?: string; children: (ids: FieldIds) => ReactNode }) => {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  const control = children({ id, describedBy, invalid: error ? true : undefined, className: hideLabel ? controlClass : cn(cellControlClass, inRow && "lg:min-h-10 lg:py-2") });
  const name = (
    <label htmlFor={id} className={hideLabel ? "sr-only" : cn("type-label px-3 pt-1.5", inRow && "lg:sr-only")}>
      {label}
      {optionalLabel ? <span className="ml-1.5 font-normal">({optionalLabel})</span> : null}
    </label>
  );
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", inRow && "lg:-ml-px lg:-mt-px", className)}>
      {hideLabel ? (
        <>
          {name}
          {control}
        </>
      ) : (
        <div className={cn(cellClass, inRow && "lg:rounded-none lg:has-focus-visible:z-10")}>
          {name}
          {control}
        </div>
      )}
      {hint ? (
        <p id={`${id}-hint`} className="type-label">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
};

type ControlProps<Tag extends "input" | "select" | "textarea"> = FieldProps & Omit<ComponentProps<Tag>, "className"> & { controlClassName?: string };

export const TextField = ({ label, hint, error, hideLabel, optionalLabel, inRow, className, controlClassName, id, ...rest }: ControlProps<"input">) => (
  <FieldShell {...{ label, hint, error, hideLabel, optionalLabel, inRow, className, id }}>
    {(ids) => <input {...rest} id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={cn(ids.className, controlClassName)} />}
  </FieldShell>
);

export const SelectField = ({ label, hint, error, hideLabel, optionalLabel, inRow, className, controlClassName, id, children, ...rest }: ControlProps<"select">) => (
  <FieldShell {...{ label, hint, error, hideLabel, optionalLabel, inRow, className, id }}>
    {(ids) => (
      // The arrow of the browser keeps its place at the right; options are painted on a slip.
      <select {...rest} id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={cn(ids.className, "[&>option]:bg-slip", hideLabel ? null : "pl-2", controlClassName)}>
        {children}
      </select>
    )}
  </FieldShell>
);

export const TextAreaField = ({ label, hint, error, hideLabel, optionalLabel, inRow, className, controlClassName, id, ...rest }: ControlProps<"textarea">) => (
  <FieldShell {...{ label, hint, error, hideLabel, optionalLabel, inRow, className, id }}>
    {(ids) => (
      <textarea rows={4} {...rest} id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={cn(ids.className, "resize-y", controlClassName)} />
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
        className="mt-px size-5 shrink-0 rounded-sm accent-[rgb(var(--color-primary-ink))]"
      />
      <div>
        <label htmlFor={id} className="text-sm font-medium text-text">
          {label}
        </label>
        {hint ? (
          <p id={`${id}-hint`} className="type-label">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
};
