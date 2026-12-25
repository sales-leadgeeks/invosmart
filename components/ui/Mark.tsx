import { cn } from "@/lib/cn";

type MarkProps = {
  /** "draft" is only sketched, "void" is crossed out. */
  kind?: "open" | "draft" | "void";
  /** How much of it is settled, 0 to 1: the box fills from the bottom. */
  share?: number;
  className?: string;
};

/** The box in front of a state. The word next to it says the same. */
export const Mark = ({ kind = "open", share = 0, className }: MarkProps) => (
  <svg viewBox="0 0 12 12" aria-hidden className={cn("size-3 shrink-0", className)}>
    <rect
      x="0.75"
      y="0.75"
      width="10.5"
      height="10.5"
      fill="currentColor"
      className="origin-bottom transition-transform duration-state ease-settle [transform-box:fill-box]"
      style={{ transform: `scaleY(${Math.min(1, Math.max(0, share))})` }}
    />
    <rect x="0.75" y="0.75" width="10.5" height="10.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={kind === "draft" ? "2.1 1.4" : undefined} />
    {kind === "void" ? <path d="M1 11 11 1" stroke="currentColor" strokeWidth="1.5" /> : null}
  </svg>
);
