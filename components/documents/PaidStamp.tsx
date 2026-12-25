"use client";

import { useState } from "react";

import { Lottie } from "@/components/motion/Lottie";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

/** The ring in the animation: 78 of its 160 units, with its center at 80, 124. Both are shown 60 pixels wide. */
const RING = 60;
const SCALE = RING / 78;

/** What the rubber stamp leaves, as the last frame of the animation has it. */
const Seal = () => (
  <svg viewBox="41 85 78 78" aria-hidden className="size-full" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="80" cy="124" r="36" strokeWidth="6" />
    <circle cx="80" cy="124" r="28.5" strokeWidth="2" />
    <path d="m66 125 10 10 20-22" strokeWidth="8" />
  </svg>
);

/**
 * The stamp on an invoice that is fully paid, with its date. When the payment
 * arrives while the page is open, a rubber stamp comes down once; on a page
 * that opens paid the ring is simply there. It is the place that says when it
 * was paid, so the words never wait for the animation.
 */
export function PaidStamp({ paidAt, className }: { /** Null until it is paid. */ paidAt: string | null; className?: string }) {
  const { t, format } = useTranslation();
  const [openedPaid] = useState(paidAt !== null);
  if (paidAt === null) return null;
  return (
    <div className={cn("ls-glass pointer-events-none inline-flex items-center gap-3 px-5 py-3.5 text-success", className)}>
      <div className="relative shrink-0" style={{ width: RING, height: RING }}>
        {openedPaid ? (
          <Seal />
        ) : (
          <div className="absolute" style={{ width: 160 * SCALE, left: RING / 2 - 80 * SCALE, top: RING / 2 - 124 * SCALE }}>
            <Lottie name="paid-stamp" />
          </div>
        )}
      </div>
      <div>
        <p className="font-narrow text-3xl font-bold leading-none">{t("invoices.status.paid")}</p>
        <p className="mt-1 text-xs font-semibold tabular-nums">{format.date(new Date(paidAt))}</p>
      </div>
    </div>
  );
}
