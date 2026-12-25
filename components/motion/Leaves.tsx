"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { usePresence } from "@/lib/motion/usePresence";

const Leaving = createContext(false);

/** True for a dialog that was taken away: it closes itself and is gone when it has left. */
export const useLeaving = () => useContext(Leaving);

/** Keeps what was inside for as long as it takes to leave, as it last was. */
export function Leaves({ children }: { children: ReactNode }) {
  const there = Boolean(children);
  const [last, setLast] = useState(children);
  if (there && last !== children) setLast(children);
  const { present } = usePresence(there);
  return present ? <Leaving.Provider value={!there}>{there ? children : last}</Leaving.Provider> : null;
}
