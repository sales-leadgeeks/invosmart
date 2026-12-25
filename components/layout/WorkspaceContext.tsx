"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { WorkspacePermission } from "@/lib/workspaces";

export type WorkspaceSummary = { id: string; name: string; role: string };

export type ActiveWorkspace = WorkspaceSummary & {
  currency: string;
  timeZone: string;
  permissions: WorkspacePermission[];
};

type WorkspaceContextValue = {
  /** Null while a signed-in user has no workspace yet. */
  workspace: ActiveWorkspace | null;
  workspaces: WorkspaceSummary[];
  user: { name: string | null; email: string | null };
  isPlatformAdmin: boolean;
};

const WorkspaceContext = createContext<WorkspaceContextValue>({
  workspace: null,
  workspaces: [],
  user: { name: null, email: null },
  isPlatformAdmin: false,
});

export const WorkspaceProvider = ({ value, children }: { value: WorkspaceContextValue; children: ReactNode }) => (
  <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
);

export const useWorkspace = () => {
  const value = useContext(WorkspaceContext);
  return {
    ...value,
    /** For showing or hiding controls only; every route checks on the server. */
    can: (permission: WorkspacePermission) => value.workspace?.permissions.includes(permission) ?? false,
  };
};
