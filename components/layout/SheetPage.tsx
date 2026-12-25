import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type SheetPageProps = {
  /** At the end of the stub. */
  tools?: ReactNode;
  /** Beside the words where the window has room for it. */
  art?: ReactNode;
  wide?: boolean;
  children: ReactNode;
};

/** A page outside the app: the same stub and sheet, without the menu. */
export const SheetPage = ({ tools, art, wide = false, children }: SheetPageProps) => (
  <div className="relative min-h-dvh lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]">
    <header className="relative flex h-14 items-center justify-between px-5 sm:px-8 lg:h-dvh lg:flex-col lg:items-start lg:px-5 lg:py-5">
      <Link href="/" className="text-lg font-bold">
        InvoSmart
      </Link>
      {tools}
      <span aria-hidden className="perforated-y absolute inset-y-0 -right-[1.5px] max-lg:hidden" />
      <span aria-hidden className="perforated-x absolute inset-x-0 -bottom-[1.5px] lg:hidden" />
    </header>
    <main className={cn("relative w-full px-5 pb-16 pt-10 sm:px-8 lg:px-10 lg:pt-[14vh]", wide ? "max-w-3xl" : "max-w-lg")}>{children}</main>
    {art ? <div className="moves absolute bottom-[14vh] right-[7vw] w-[min(30vw,27rem)] max-xl:hidden">{art}</div> : null}
  </div>
);
