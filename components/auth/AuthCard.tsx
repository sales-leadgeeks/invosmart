import type { ReactNode } from "react";

type AuthCardProps = {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Links to the other account pages. */
  footer?: ReactNode;
};

/** The one card of a page outside the app: sign in, register, reset, confirm. */
export const AuthCard = ({ title, description, children, footer }: AuthCardProps) => (
  <>
    <section className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-5 sm:p-7">
      <header>
        <h1 className="text-xl">{title}</h1>
        {description ? <p className="mt-1.5 text-sm text-muted">{description}</p> : null}
      </header>
      {children}
    </section>
    {footer ? <p className="text-center text-sm text-muted">{footer}</p> : null}
  </>
);

export const authLinkClass = "font-medium text-primary-ink underline-offset-4 hover:underline";
