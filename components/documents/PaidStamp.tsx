"use client";

import { useState } from "react";

import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

/**
 * The stamp on an invoice that is fully paid, with its date. It lands once, when
 * the payment arrives while the page is open; on a page that opens paid it is
 * simply there. The state is also written next to the number.
 */
export function PaidStamp({ paidAt, className }: { /** Null until it is paid. */ paidAt: string | null; className?: string }) {
  const { t, format } = useTranslation();
  const [openedPaid] = useState(paidAt !== null);
  if (paidAt === null) return null;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none inline-flex -rotate-[7deg] flex-col items-center border-[3px] border-double border-success px-4 pb-1.5 pt-1 text-success",
        !openedPaid && "stamp-lands",
        className,
      )}
    >
      <span className="text-3xl font-extrabold leading-none [font-stretch:78%]">{t("invoices.status.paid")}</span>
      <span className="mt-1 text-xs font-semibold tabular-nums">{format.date(new Date(paidAt))}</span>
    </div>
  );
}
