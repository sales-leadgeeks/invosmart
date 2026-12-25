"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Section";
import { useHydrated } from "@/hooks/useHydrated";
import { ApiRequestError, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export type FieldErrors<Field extends string> = Partial<Record<Field, string | null>>;

type AccountFormProps<Field extends string> = {
  fields: readonly Field[];
  submitLabel: string;
  submitClassName?: string;
  /** "secondary" where the form is one of several on the page. */
  submitVariant?: "primary" | "secondary";
  /** An error from before this form was used, for example from the address bar. */
  initialError?: string | null;
  /** What is wrong with each field; nulls let the form through. */
  validate: (values: Record<Field, string>) => FieldErrors<Field>;
  /** Resolves on success. A string is an error to show; a thrown API error is translated. */
  onSubmit: (values: Record<Field, string>, form: HTMLFormElement) => Promise<string | void>;
  children: (errors: FieldErrors<Field>) => ReactNode;
};

/**
 * Form for names, addresses and passwords. The inputs keep their own value, so
 * password managers can fill them, and nothing is submitted before React has
 * attached: the browser would otherwise post the form by itself.
 */
export function AccountForm<Field extends string>({
  fields,
  submitLabel,
  submitClassName = "w-full",
  submitVariant,
  initialError = null,
  validate,
  onSubmit,
  children,
}: AccountFormProps<Field>) {
  const { t } = useTranslation();
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const values = Object.fromEntries(fields.map((field) => [field, String(data.get(field) ?? "")])) as Record<Field, string>;
    const invalid = validate(values);
    setErrors(invalid);
    setFormError(null);
    if (Object.values(invalid).some(Boolean)) return;

    setBusy(true);
    try {
      setFormError((await onSubmit(values, form)) ?? null);
    } catch (failure) {
      const message = describeError(failure, t);
      const field = failure instanceof ApiRequestError ? fields.find((name) => name === failure.field) : undefined;
      if (field) setErrors({ [field]: message } as FieldErrors<Field>);
      else setFormError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} method="post" onSubmit={submit} noValidate className="flex flex-col gap-4">
      {children(errors)}
      {formError ? <Notice tone="danger">{formError}</Notice> : null}
      <Button type="submit" variant={submitVariant} disabled={!hydrated} loading={busy} className={submitClassName}>
        {submitLabel}
      </Button>
    </form>
  );
}
