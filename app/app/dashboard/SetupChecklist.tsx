"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { SectionHeader } from "@/components/ui/Section";
import { StepMark } from "@/components/ui/Steps";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

import { Guide } from "./Scene";
import { nextStep, SETUP_STEPS, type SetupDone } from "./setup";

type SetupChecklistProps = { workspaceId: string; done: SetupDone; /** The next step is what there is to do on the page, so it has the guide and the main button. */ leads: boolean };

/** What a new workspace still needs. The steps tick themselves off; it is gone when all are done. */
export function SetupChecklist({ workspaceId, done, leads }: SetupChecklistProps) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [skipping, setSkipping] = useState(false);
  const next = nextStep(done);
  if (!next) return null;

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
    <section className="card p-4 sm:p-8">
      <SectionHeader
        className="pt-0!"
        title={t("setup.title")}
        description={t("setup.progress", { count: SETUP_STEPS.filter(({ step }) => done[step]).length, total: SETUP_STEPS.length })}
        actions={
          <Button variant="ghost" size="sm" className="-mx-3" loading={skipping} onClick={() => void skip()}>
            {t("setup.skip")}
          </Button>
        }
      />
      <ol>
        {SETUP_STEPS.map(({ step, href }, index) => {
          const title = t(`setup.steps.${step}`);
          if (done[step])
            return (
              <li key={step} data-step={step} className="flex items-center gap-4 border-t border-line py-3 text-muted">
                <StepMark state="done" />
                {title}
                <span className="sr-only">{t("setup.done")}</span>
              </li>
            );
          if (step !== next)
            return (
              <li key={step} data-step={step} className="border-t border-line">
                <Link href={href} className="flex items-center gap-4 rounded-md py-3 transition-colors duration-press hover:bg-overlay/6">
                  <StepMark state="ahead" number={index + 1} />
                  <span className="min-w-0 flex-1">
                    <span className="ink-link block w-fit font-semibold">{title}</span>
                    <span className="block text-muted">{t(`setup.hints.${step}`)}</span>
                  </span>
                </Link>
              </li>
            );
          return (
            <li key={step} data-step={step} data-next={`setup:${step}`} className="moves flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line py-4">
              <StepMark state="current" number={index + 1} />
              <span className="min-w-0 flex-1 max-sm:basis-[calc(100%-3rem)]">
                <span className="block text-lg font-semibold">{title}</span>
                <span className="block text-muted">{t(`setup.hints.${step}`)}</span>
              </span>
              <span className="flex items-center gap-3 max-sm:pl-11">
                {leads ? <Guide /> : null}
                <ButtonLink href={href} variant={leads ? "primary" : "secondary"} className="rounded-xl!" data-press>
                  {t("setup.start")}
                  <span className="sr-only">: {title}</span>
                </ButtonLink>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
