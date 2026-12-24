"use client";

import { ChevronRight, Circle, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

const STEPS = [
  { step: "business", href: "/app/settings/workspace" },
  { step: "payment", href: "/app/settings/workspace" },
  { step: "client", href: "/app/clients/new" },
  { step: "invoice", href: "/app/invoices/new" },
  { step: "sent", href: "/app/invoices?status=DRAFT" },
] as const;

type SetupChecklistProps = { workspaceId: string; done: Record<(typeof STEPS)[number]["step"], boolean> };

/** What a new workspace still needs. The steps tick themselves off; it is gone when all are done. */
export function SetupChecklist({ workspaceId, done }: SetupChecklistProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [skipping, setSkipping] = useState(false);
  const count = STEPS.filter(({ step }) => done[step]).length;
  if (count === STEPS.length) return null;

  const skip = async () => {
    setSkipping(true);
    try {
      await apiRequest(`/api/workspaces/${workspaceId}`, { method: "PATCH", body: { setupSkipped: true } });
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
      setSkipping(false);
    }
  };

  return (
    <Card className="mb-5">
      <CardHeader
        title={t("setup.title")}
        description={t("setup.progress", { count, total: STEPS.length })}
        actions={
          <Button variant="ghost" size="sm" loading={skipping} onClick={() => void skip()}>
            {t("setup.skip")}
          </Button>
        }
      />
      <ol className="divide-y divide-line">
        {STEPS.map(({ step, href }) =>
          done[step] ? (
            <li key={step} className="flex items-center gap-3 px-4 py-3 text-sm text-muted sm:px-5">
              <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
              {t(`setup.steps.${step}`)}
              <span className="sr-only">{t("setup.done")}</span>
            </li>
          ) : (
            <li key={step}>
              <Link href={href} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-overlay/[0.03] sm:px-5">
                <Circle className="size-5 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t(`setup.steps.${step}`)}</span>
                  <span className="block text-muted">{t(`setup.hints.${step}`)}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ),
        )}
      </ol>
    </Card>
  );
}
