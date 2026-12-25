import { useEffect, useState } from "react";

import { DURATION, mayMove } from "./tokens";

/** Keeps something that was closed on the page while it leaves. `leaving` marks that time. */
export const usePresence = (open: boolean): { present: boolean; leaving: boolean } => {
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);

  useEffect(() => {
    if (open || !kept) return;
    const timer = window.setTimeout(() => setKept(false), mayMove() ? DURATION.leave : 0);
    return () => window.clearTimeout(timer);
  }, [open, kept]);

  // Where nothing moves, closed means gone at once.
  const leaving = !open && kept && mayMove();
  return { present: open || leaving, leaving };
};
