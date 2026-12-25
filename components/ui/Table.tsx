import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

type TableProps = ComponentProps<"table"> & {
  label: string;
  /** Vertical rules too, for the items of a document: that is what its form looks like. */
  grid?: boolean;
};

/**
 * Ruled rows on the sheet. On narrow screens the table scrolls sideways inside
 * its own box, so the page never does; the box is focusable so the keyboard can
 * scroll it. It is positioned to also contain labels for screen readers, which
 * are absolute.
 */
export const Table = ({ className, label, grid = false, ...rest }: TableProps) => (
  <div role="region" aria-label={label} tabIndex={0} className="relative -mx-1 overflow-x-auto overflow-y-hidden px-1 py-0.5">
    <table
      {...rest}
      className={cn(
        "w-full border-collapse text-sm",
        grid && "border border-edge [&_td]:border-x [&_td]:border-edge [&_td]:px-3! [&_th]:border-x [&_th]:border-edge [&_th]:px-3!",
        className,
      )}
    />
  </div>
);

export const Th = ({ className, numeric, ...rest }: ComponentProps<"th"> & { numeric?: boolean }) => (
  <th scope="col" {...rest} className={cn("type-label whitespace-nowrap border-b border-edge px-1.5 py-2 first:pl-0 last:pr-0 sm:px-3", numeric ? "text-right" : "text-left", className)} />
);

export const Td = ({ className, numeric, ...rest }: ComponentProps<"td"> & { numeric?: boolean }) => (
  <td {...rest} className={cn("px-1.5 py-2.5 align-middle first:pl-0 last:pr-0 sm:px-3", numeric && "text-right tabular-nums", className)} />
);

export const Tr = ({ className, ...rest }: ComponentProps<"tr">) => (
  <tr {...rest} className={cn("border-b border-line transition-colors duration-feedback hover:bg-overlay/6", className)} />
);
