import { cn } from "@/lib/cn";

export type StepState = "done" | "current" | "ahead";

type StepMarkProps = { state: StepState; /** Shown while it is not done. */ number?: number; /** Draw the check at once, for something that has just finished. */ draw?: boolean; className?: string };

/** The mark of a step: its number, and a green check that is drawn when it is done. */
export const StepMark = ({ state, number, draw = false, className }: StepMarkProps) => (
  <span aria-hidden className={cn("relative inline-flex size-7 shrink-0 items-center justify-center rounded-full", state === "done" ? "text-success" : "text-primary-ink", className)}>
    <svg viewBox="0 0 28 28" className="absolute inset-0 size-full" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="14" cy="14" r="12.5" strokeWidth="1.8" opacity={state === "ahead" ? 0.45 : 1} />
      <path d="m8.5 14.5 4 4 7.5-8.5" strokeWidth="2.6" pathLength={1} className={cn("drawn", draw && "drawn-now")} data-drawn={state === "done" || undefined} />
    </svg>
    {number && state !== "done" ? <span className={cn("text-xs font-bold tabular-nums", state === "ahead" && "opacity-80")}>{number}</span> : null}
  </span>
);

type StepsProps = { label: string; steps: Array<{ key: string; label: string; state: StepState }>; /** For a screen reader: "Done". */ doneLabel: string; className?: string };

/** Where somebody is in something that takes several steps. */
export const Steps = ({ label, steps, doneLabel, className }: StepsProps) => (
  <ol aria-label={label} className={className}>
    {steps.map(({ key, label: text, state }, index) => (
      <li key={key} aria-current={state === "current" ? "step" : undefined} className="relative flex items-center gap-3 pb-6 last:pb-0">
        {index < steps.length - 1 ? (
          <span aria-hidden className="absolute bottom-1 left-[0.8125rem] top-8 w-0.5 bg-line">
            <span className="block h-full origin-top bg-success transition-transform duration-large" style={{ transform: `scaleY(${state === "done" ? 1 : 0})` }} />
          </span>
        ) : null}
        <StepMark state={state} number={index + 1} />
        <span className={cn("transition-colors duration-small", state === "current" ? "font-bold" : state === "ahead" ? "text-muted" : "font-medium")}>
          {text}
          {state === "done" ? <span className="sr-only">, {doneLabel}</span> : null}
        </span>
      </li>
    ))}
  </ol>
);
