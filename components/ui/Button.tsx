import Link from "next/link";
import { Loader2 } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-primary-fill text-on-primary hover:bg-primary-fill/88",
  secondary: "border-edge text-text hover:bg-overlay/10",
  ghost: "border-transparent text-primary-ink underline decoration-1 underline-offset-4 hover:bg-overlay/10",
  danger: "border-danger/65 text-danger hover:bg-danger/10",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "min-h-8 gap-1.5 px-3",
  md: "min-h-10 gap-2 px-4",
};

const buttonClasses = (variant: ButtonVariant, size: ButtonSize, className?: string) =>
  cn(
    "inline-flex items-center justify-center whitespace-nowrap rounded-sm border text-sm font-semibold",
    "transition-[background-color,transform] duration-feedback active:translate-y-px",
    "aria-disabled:pointer-events-none aria-disabled:opacity-60 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-y-0",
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
