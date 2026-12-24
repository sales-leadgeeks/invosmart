import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

/**
 * Dense data table. On narrow screens it scrolls sideways inside its own box,
 * so the page never does; the box is focusable so the keyboard can scroll it.
 * It is positioned to also contain labels for screen readers, which are absolute.
 */
export const Table = ({ className, label, ...rest }: ComponentProps<"table"> & { label: string }) => (
  <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto">
    <table {...rest} className={cn("w-full border-collapse text-sm", className)} />
  </div>
);

export const Th = ({ className, numeric, ...rest }: ComponentProps<"th"> & { numeric?: boolean }) => (
  <th
    scope="col"
    {...rest}
    className={cn("whitespace-nowrap border-b border-line px-1.5 py-2 text-xs sm:px-3 font-medium text-muted first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5", numeric ? "text-right" : "text-left", className)}
  />
);

export const Td = ({ className, numeric, ...rest }: ComponentProps<"td"> & { numeric?: boolean }) => (
  <td {...rest} className={cn("px-1.5 py-2.5 align-middle sm:px-3 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5", numeric && "text-right tabular-nums", className)} />
);

export const Tr = ({ className, ...rest }: ComponentProps<"tr">) => (
  <tr {...rest} className={cn("border-b border-line last:border-b-0 hover:bg-overlay/[0.03]", className)} />
);
