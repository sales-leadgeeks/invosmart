import Link from "next/link";
import { Download, Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary-fill text-on-primary hover:brightness-110 active:brightness-95",
  secondary: "border border-line bg-surface text-text hover:bg-raised",
  ghost: "text-text hover:bg-overlay/8",
  danger: "border border-danger/50 bg-danger/10 text-danger hover:bg-danger/20",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "min-h-8 gap-1.5 rounded-lg px-3 text-sm",
  md: "min-h-10 gap-2 rounded-lg px-4 text-sm",
};

const buttonClasses = (variant: ButtonVariant, size: ButtonSize, className?: string) =>
  cn(
    "inline-flex items-center justify-center whitespace-nowrap font-medium transition-[background-color,filter] duration-150",
    "aria-disabled:pointer-events-none aria-disabled:opacity-60 disabled:cursor-not-allowed disabled:opacity-60",
    VARIANTS[variant],
    SIZES[size],
    className,
  );

type SharedProps = { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode };

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & SharedProps & {
  /** Shows a spinner and blocks clicks; the label stays, so the width does not jump. */
  loading?: boolean;
};

export function Button({
  children,
  className,
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, className)}
    >
      {loading ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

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

/** A generated file, opened in a new tab. A plain link: prefetching would create the file for nothing. */
export const FileLink = ({ href, children, variant = "secondary", size = "md" }: { href: string; children: ReactNode } & Omit<SharedProps, "icon">) => (
  <a href={href} target="_blank" rel="noreferrer" className={buttonClasses(variant, size)}>
    <Download className="size-4" aria-hidden />
    {children}
  </a>
);
