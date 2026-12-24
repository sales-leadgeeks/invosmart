"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState } from "@/components/ui/Card";
import { useTranslation } from "@/lib/i18n";
import { loadSentry } from "@/lib/monitoring/sentry-browser";

export type PageErrorProps = { error: Error & { digest?: string }; reset: () => void };

/** What an error.tsx shows. The error itself only goes to Sentry; people get its reference. */
export function PageError({ error, reset, home }: PageErrorProps & { home: { href: string; label: string } }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [retrying, startTransition] = useTransition();

  useEffect(() => {
    void loadSentry()
      ?.then(({ captureException }) => captureException(error))
      .catch(() => undefined);
  }, [error]);

  const retry = () =>
    startTransition(() => {
      // Asks the server again; reset() alone would only render the same answer.
      router.refresh();
      reset();
    });

  return (
    <Card role="alert" className="mx-auto w-full max-w-xl">
      <EmptyState
        titleAs="h1"
        title={t("crash.title")}
        description={
          <>
            {t("crash.body")}
            {error.digest ? <span className="mt-2 block">{t("crash.reference", { digest: error.digest })}</span> : null}
          </>
        }
        action={
          <>
            <Button loading={retrying} onClick={retry}>
              {t("common.retry")}
            </Button>
            <ButtonLink href={home.href} variant="secondary">
              {home.label}
            </ButtonLink>
          </>
        }
      />
    </Card>
  );
}
