import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type SheetPageProps = {
  /** At the end of the bar. */
  tools?: ReactNode;
  /** Beside the card where the window has room for it. */
  art?: ReactNode;
  wide?: boolean;
  /** The content is a card of its own. */
  bare?: boolean;
  children: ReactNode;
};

/** A page outside the app: one raised card on the same ground, without the menu. */
export const SheetPage = ({ tools, art, wide = false, bare = false, children }: SheetPageProps) => (
  <div className="ls-ground flex min-h-dvh flex-col">
    <header className="flex items-center justify-between gap-4 px-5 py-5 sm:px-8 lg:px-12">
      <Link href="/" className="text-lg font-bold">
        InvoSmart
      </Link>
      {tools}
    </header>
    <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-x-16 px-4 pb-16 pt-4 sm:px-8 xl:grid-cols-[auto_minmax(0,1fr)]">
      <main className={cn("mx-auto w-full", !bare && "ls-card p-6 sm:p-10", wide ? "max-w-3xl" : "max-w-md xl:w-[28rem]", !art && "xl:col-span-2")}>{children}</main>
      {art ? <div className="max-xl:hidden">{art}</div> : null}
    </div>
  </div>
);
