"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";

import { GlossLink } from "@/components/ui/Gloss";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

import { NextPanel, Tile, TileLink } from "./NextPanel";
import { nextStep, SETUP_STEPS, type SetupDone } from "./setup";

type SetupChecklistProps = { workspaceId: string; done: SetupDone; /** The next step is what there is to do on the page, so it is lit and has the main button. */ leads: boolean };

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

  const count = SETUP_STEPS.filter(({ step }) => done[step]).length;
  const progress = t("setup.progress", { count, total: SETUP_STEPS.length });
  const start = SETUP_STEPS.find(({ step }) => step === next)!;
  const tiles = (
    <ol data-tiles className="isolate grid grid-cols-1 gap-1">
      {SETUP_STEPS.map(({ step, href }, index) => {
        const title = t(`setup.steps.${step}`);
        const state = done[step] ? "done" : step === next ? "current" : "ahead";
        return (
          <Tile key={step} data-step={step} lit={leads && state === "current"} className={state === "current" ? "py-3.5" : "min-h-13!"}>
            <Mark state={state} number={index + 1} />
            <span className="min-w-0 flex-1">
              {state === "ahead" ? <TileLink href={href}>{title}</TileLink> : <span className={cn("block", state === "current" ? "text-base font-semibold" : "text-muted")}>{title}</span>}
              {state === "current" ? <span className="block text-sm text-muted">{t(`setup.hints.${step}`)}</span> : null}
              {state === "done" ? <span className="sr-only">{t("setup.done")}</span> : null}
            </span>
          </Tile>
        );
      })}
    </ol>
  );
  const hide = (
    <button type="button" className="ls-card pill" disabled={skipping} aria-busy={skipping || undefined} onClick={() => void skip()}>
      {t("setup.skip")}
    </button>
  );
  const startLabel = (
    <>
      {t("setup.start")}
      <span className="sr-only">: {t(`setup.steps.${next}`)}</span>
    </>
  );

  if (!leads)
    return (
      <section className="ls-card p-3">
        <h2 className="px-3 pt-3 text-xl">{t("setup.title")}</h2>
        <p className="type-label px-3 pb-4">{progress}</p>
        <div className="ls-well p-1">{tiles}</div>
        <div className="flex flex-wrap gap-3 px-1 pb-1 pt-4">
          <Link href={start.href} className="ls-card pill">
            {startLabel}
          </Link>
          {hide}
        </div>
      </section>
    );
  return (
    <NextPanel
      title={t("setup.title")}
      description={progress}
      mark={
        <span aria-hidden className="ls-dial w-16 shrink-0" style={{ "--p": (count / SETUP_STEPS.length) * 100 } as CSSProperties}>
          <span className="text-base font-bold tabular-nums text-[var(--on)]">
            {count}/{SETUP_STEPS.length}
          </span>
        </span>
      }
      action={
        <>
          <GlossLink href={start.href} className="flex-1">
            {startLabel}
          </GlossLink>
          {hide}
        </>
      }
    >
      {tiles}
    </NextPanel>
  );
}

/** A finished step is a small jelly with a check that is drawn, the others are rings. */
const Mark = ({ state, number }: { state: "done" | "current" | "ahead"; number: number }) =>
  state === "done" ? (
    <span aria-hidden className="ls-icon size-7! shrink-0 rounded-full!">
      <svg viewBox="0 0 28 28" className="size-6" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m8.5 14.5 4 4 7.5-8.5" pathLength={1} className="drawn" data-drawn />
      </svg>
    </span>
  ) : (
    <span
      aria-hidden
      className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums", state === "current" ? "bg-text text-[#0b0815]" : "bg-overlay/15 text-text")}
    >
      {number}
    </span>
  );
