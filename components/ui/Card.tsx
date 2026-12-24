import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/cn";

export const Card = ({ className, ...rest }: ComponentProps<"section">) => (
  <section {...rest} className={cn("rounded-xl border border-line bg-surface", className)} />
);

type CardHeaderProps = { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string };

export const CardHeader = ({ title, description, actions, className }: CardHeaderProps) => (
  <header className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5", className)}>
    <div className="min-w-0">
      <h2 className="text-base">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export const CardBody = ({ className, ...rest }: ComponentProps<"div">) => <div {...rest} className={cn("p-4 sm:p-5", className)} />;

/** Page title with its main actions; one per page. */
export const PageHeader = ({ title, description, actions, className }: CardHeaderProps) => (
  <div className={cn("mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3", className)}>
    <div className="min-w-0">
      <h1 className="text-2xl">{title}</h1>
      {description ? <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
  /** Set when the empty state is the whole page. */
  titleAs?: "p" | "h1";
};

export const EmptyState = ({ title, description, action, icon, className, titleAs: Title = "p" }: EmptyStateProps) => (
  <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
    {icon ? <div className="mb-3 text-muted [&>svg]:size-8">{icon}</div> : null}
    <Title className={cn("text-text", Title === "h1" ? "text-xl" : "font-medium")}>{title}</Title>
    {description ? <p className="mt-1 max-w-md text-sm text-muted">{description}</p> : null}
    {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
  </div>
);

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

const TONES: Record<Tone, string> = {
  neutral: "border-line bg-raised text-text",
  info: "border-info/30 bg-info/10 text-info",
  success: "border-success/30 bg-success/10 text-success",
  warning: "border-warning/30 bg-warning/10 text-warning",
  danger: "border-danger/30 bg-danger/10 text-danger",
};

export const Badge = ({ tone = "neutral", className, ...rest }: ComponentProps<"span"> & { tone?: Tone }) => (
  <span {...rest} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium", TONES[tone], className)} />
);

/** A message about the page or form. Use role="alert" (danger) for new problems. */
export const Notice = ({ tone = "info", title, children, className, action }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string; action?: ReactNode }) => (
  <div
    role={tone === "danger" ? "alert" : "status"}
    className={cn("flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm", TONES[tone], className)}
  >
    <div className="min-w-0">
      {title ? <p className="font-semibold">{title}</p> : null}
      {children ? <div className={cn(title ? "mt-0.5" : null, "text-text")}>{children}</div> : null}
    </div>
    {action}
  </div>
);
