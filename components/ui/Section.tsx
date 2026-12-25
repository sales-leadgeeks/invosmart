import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/cn";

/** A part of the sheet: a rule of ink, a title, content. Not a box. */
export const Section = ({ className, ...rest }: ComponentProps<"section">) => (
  <section {...rest} className={cn("border-t-2 border-primary-ink", className)} />
);

type HeaderProps = { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string };

export const SectionHeader = ({ title, description, actions, className }: HeaderProps) => (
  <header className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-3 pt-2.5", className)}>
    <div className="min-w-0">
      <h2 className="text-lg">{title}</h2>
      {description ? <p className="type-label mt-0.5 max-w-[68ch]">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export const SectionBody = ({ className, ...rest }: ComponentProps<"div">) => <div {...rest} className={cn("py-4", className)} />;

/** Page title with its main actions; one per page. */
export const PageHeader = ({ title, description, actions, className }: HeaderProps) => (
  <div className={cn("mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4", className)}>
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

/** Stands where the first row will be, on ruled lines that wait for it. */
export const EmptyState = ({ title, description, action, art, className, titleAs: Title = "p" }: EmptyStateProps) => (
  <div className={cn("flex flex-col items-start gap-x-10 gap-y-5 border-y border-line py-8 sm:flex-row sm:items-center", className)}>
    {art ? <div className="w-36 shrink-0 sm:w-44">{art}</div> : null}
    <div>
      <Title className={Title === "h1" ? "type-title" : "text-lg font-semibold"}>{title}</Title>
      {description ? <p className="mt-2 max-w-[60ch] text-muted">{description}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap gap-2">{action}</div> : null}
    </div>
  </div>
);

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

const INKS: Record<Tone, string> = {
  neutral: "text-primary-ink",
  info: "text-primary-ink",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

/** A state in one or two words, in a thin frame of its own ink. */
export const Badge = ({ tone = "neutral", className, ...rest }: ComponentProps<"span"> & { tone?: Tone }) => (
  <span
    {...rest}
    className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-sm border border-current px-1.5 text-xs font-semibold leading-5", INKS[tone], className)}
  />
);

/** A message about the page or form. Use tone="danger" for new problems: it is announced at once. */
export const Notice = ({ tone = "info", title, children, className, action }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string; action?: ReactNode }) => (
  <div
    role={tone === "danger" ? "alert" : "status"}
    className={cn("flex flex-wrap items-center justify-between gap-3 rounded-sm border border-current bg-surface px-4 py-3 text-sm", INKS[tone], className)}
  >
    <div className="min-w-0">
      {title ? <p className="font-semibold">{title}</p> : null}
      {children ? <div className={cn(title ? "mt-0.5" : null, "text-text")}>{children}</div> : null}
    </div>
    {action}
  </div>
);
