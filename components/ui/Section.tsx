import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/cn";

type SectionProps = ComponentProps<"section"> & { /** Pressed into the ground instead of raised above it, so that neighbours are told apart. */ sunk?: boolean };

/** A part of a page: a raised card (app/living-surface.css). */
export const Section = ({ className, sunk = false, ...rest }: SectionProps) => <section {...rest} className={cn(sunk ? "ls-well" : "ls-card", "min-w-0 p-4 sm:p-6", className)} />;

type HeaderProps = { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string };

export const SectionHeader = ({ title, description, actions, className }: HeaderProps) => (
  <header className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-1 pb-4 pt-0.5", className)}>
    <div className="min-w-0">
      <h2 className="text-xl">{title}</h2>
      {description ? <p className="type-label mt-0.5 max-w-[68ch]">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export const SectionBody = ({ className, ...rest }: ComponentProps<"div">) => <div {...rest} className={cn("px-1 pb-1", className)} />;

/** Page title with its main actions; one per page. */
export const PageHeader = ({ title, description, actions, className }: HeaderProps) => (
  <div className={cn("mb-8 mt-1 flex flex-wrap items-end justify-between gap-x-8 gap-y-5", className)}>
    <div className="min-w-0">
      <h1 className="type-title">{title}</h1>
      {description ? <p className="mt-2 max-w-[68ch] text-muted">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** A drawing from components/art, in a box of its own width. */
  art?: ReactNode;
  className?: string;
  /** Set when the empty state is the whole page. */
  titleAs?: "p" | "h1";
};

/** Stands where the first row will be, in the well that waits for it. As a whole page it is a card. */
export const EmptyState = ({ title, description, action, art, className, titleAs: Title = "p" }: EmptyStateProps) => (
  <div className={cn(Title === "h1" ? "ls-card" : "ls-well", "flex flex-col items-start gap-x-10 gap-y-5 p-6 sm:flex-row sm:items-center sm:p-9", className)}>
    {art ? <div className="w-36 shrink-0 sm:w-44">{art}</div> : null}
    <div>
      <Title className={Title === "h1" ? "type-title" : "text-lg font-semibold"}>{title}</Title>
      {description ? <p className="mt-2 max-w-[60ch] text-muted">{description}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap gap-2">{action}</div> : null}
    </div>
  </div>
);

/** Things below each other that are no table: they lie in the card, with a line between them. */
export const Rows = ({ className, ...rest }: ComponentProps<"ul">) => <ul {...rest} className={cn("ls-well divide-y divide-line px-4 py-1 sm:px-5", className)} />;

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

const INKS: Record<Tone, string> = {
  neutral: "text-primary-ink",
  info: "text-primary-ink",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

/** A state in one or two words, on a small drop of its own ink. */
export const Badge = ({ tone = "neutral", className, ...rest }: ComponentProps<"span"> & { tone?: Tone }) => (
  <span {...rest} className={cn("drop inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold leading-6", INKS[tone], className)} />
);

/** A message about the page or form. Use tone="danger" for new problems: it is announced at once. */
export const Notice = ({ tone = "info", title, children, className, action }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string; action?: ReactNode }) => (
  <div
    role={tone === "danger" ? "alert" : "status"}
    className={cn("drop flex flex-wrap items-center justify-between gap-3 rounded-[20px] px-5 py-4 text-sm", INKS[tone], className)}
  >
    <div className="min-w-0">
      {title ? <p className="font-semibold">{title}</p> : null}
      {children ? <div className={cn(title ? "mt-0.5" : null, "text-text")}>{children}</div> : null}
    </div>
    {action}
  </div>
);
