"use client";

import { useState, type ReactNode } from "react";

/**
 * A figure that can change while somebody looks at it, for example when a
 * payment arrives: the new one comes in from below. What a page opens with is
 * simply there.
 */
export function Changing({ value, children }: { value: string | number; children: ReactNode }) {
  const [first] = useState(value);
  const [changed, setChanged] = useState(false);
  if (!changed && value !== first) setChanged(true);
  return (
    <span key={value} className={changed ? "came-in inline-block" : undefined}>
      {children}
    </span>
  );
}
