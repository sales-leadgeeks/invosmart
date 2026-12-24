"use client";

import { createContext, type ReactNode } from "react";

import { DEFAULT_DISPLAY_TIME_ZONE } from "./format";

/** Time zone used by `useTranslation().format`; the app layout sets the workspace's. */
export const TimeZoneContext = createContext(DEFAULT_DISPLAY_TIME_ZONE);

export const TimeZoneProvider = ({ timeZone, children }: { timeZone: string; children: ReactNode }) => (
  <TimeZoneContext.Provider value={timeZone}>{children}</TimeZoneContext.Provider>
);
