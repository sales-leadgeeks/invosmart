"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Section, SectionHeader } from "@/components/ui/Section";
import { StepMark } from "@/components/ui/Steps";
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
  const next = STEPS.find(({ step }) => !done[step])?.step;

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
    <Section className="mb-12">
      <SectionHeader
        title={t("setup.title")}
        description={t("setup.progress", { count, total: STEPS.length })}
        actions={
          <Button variant="ghost" size="sm" loading={skipping} onClick={() => void skip()}>
            {t("setup.skip")}
          </Button>
        }
      />
      <ol className="divide-y divide-line border-y border-line">
        {STEPS.map(({ step, href }, index) =>
          done[step] ? (
            <li key={step} className="flex items-center gap-3 py-3 text-sm text-muted">
              <StepMark state="done" />
              {t(`setup.steps.${step}`)}
              <span className="sr-only">{t("setup.done")}</span>
            </li>
          ) : (
            <li key={step}>
              <Link href={href} className="flex items-center gap-3 py-3 text-sm hover:bg-overlay/6">
                <StepMark state={step === next ? "current" : "ahead"} number={index + 1} />
                <span className="min-w-0 flex-1">
                  <span className="ink-link block w-fit font-semibold">{t(`setup.steps.${step}`)}</span>
                  <span className="block text-muted">{t(`setup.hints.${step}`)}</span>
                </span>
              </Link>
            </li>
          ),
        )}
      </ol>
    </Section>
  );
}
