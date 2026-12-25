import Link from "next/link";
import { Loader2 } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

/** The materials are in app/living-surface.css: gloss for the one main action, a quiet raised pill for the others. */
const VARIANTS: Record<ButtonVariant, string> = {
  primary: "ls-btn",
  secondary: "ls-card pill text-text",
  ghost: "rounded-full text-primary-ink underline decoration-1 underline-offset-4 hover:bg-overlay/10",
  danger: "ls-card pill text-danger",
};

/** The stylesheet of the materials gives its button a size of its own. */
const SIZES: Record<ButtonSize, string> = {
  sm: "min-h-9 gap-1.5 px-4! py-1!",
  md: "min-h-11 gap-2 px-5! py-2!",
};

/** For what must be a <label> or <a> but looks like a button. */
export const buttonClasses = (variant: ButtonVariant, size: ButtonSize, className?: string) =>
  cn(
    "inline-flex cursor-pointer items-center justify-center whitespace-nowrap text-sm! font-semibold",
    "transition-transform duration-press aria-disabled:pointer-events-none aria-disabled:opacity-60 disabled:cursor-not-allowed disabled:opacity-60",
    variant === "primary" ? null : "active:translate-y-px disabled:active:translate-y-0",
    VARIANTS[variant],
    SIZES[size],
    className,
  );

type SharedProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** The color a button stands for. No pictures: the word already says it. */
  icon?: ReactNode;
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & SharedProps & {
  /** Shows a spinner and blocks clicks; the label stays, so the width does not jump. */
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { children, className, variant = "primary", size = "md", loading = false, icon, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, className)}
    >
      {loading ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function ButtonLink({
  children,
  className,
  variant = "primary",
  size = "md",
  icon,
  ...rest
}: ComponentProps<typeof Link> & SharedProps) {
  return (
    <Link {...rest} className={buttonClasses(variant, size, className)}>
      {icon}
      {children}
    </Link>
  );
}

type FileLinkProps = { href: string; children: ReactNode; /** Saves it under this name instead of opening it. */ download?: string } & Omit<SharedProps, "icon">;

/** A generated file or a page for others, opened in a new tab. A plain link: prefetching would create the file for nothing. */
export const FileLink = ({ href, children, download, variant = "secondary", size = "md" }: FileLinkProps) => (
  <a href={href} {...(download ? { download } : { target: "_blank", rel: "noreferrer" })} className={buttonClasses(variant, size)}>
    {children}
  </a>
);
