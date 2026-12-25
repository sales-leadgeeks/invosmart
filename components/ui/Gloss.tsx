import Link from "next/link";
import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

/**
 * The one main action on a living surface (app/living-surface.css). The button
 * cuts off what is outside it, so the ring it sends out belongs to the frame
 * around it.
 */
export const GlossLink = ({ className, children, ...rest }: ComponentProps<typeof Link>) => (
  <span data-ring className={cn("inline-flex rounded-full", className)}>
    <Link {...rest} className="ls-btn min-h-12 flex-1 whitespace-nowrap text-center">
      {children}
    </Link>
  </span>
);
