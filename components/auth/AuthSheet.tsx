import type { ReactNode } from "react";

type AuthSheetProps = {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Links to the other account pages. */
  footer?: ReactNode;
};

/** What a page outside the app is for: sign in, register, reset, confirm. */
export const AuthSheet = ({ title, description, children, footer }: AuthSheetProps) => (
  <>
    <header className="mb-6">
      <h1 className="type-title">{title}</h1>
      {description ? <p className="mt-3 text-muted">{description}</p> : null}
    </header>
    <div className="flex flex-col gap-5">{children}</div>
    {footer ? <p className="mt-8 border-t border-line pt-4">{footer}</p> : null}
  </>
);

export const authLinkClass = "ink-link font-semibold";
