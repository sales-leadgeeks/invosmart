import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { ConfirmSchema } from "@/lib/schemas";
import { closeWorkspace } from "@/lib/workspace-closing";
import { getWorkspaceSettings, updateWorkspaceSettings, WorkspaceSettingsSchema } from "@/lib/workspace-settings";

type Params = { id: string };

export const GET = workspaceRoute<Params>(
  { permission: "read", bucket: "workspace-settings", workspaceParam: "id" },
  async ({ params }) => NextResponse.json({ data: await getWorkspaceSettings(db, params.id) }),
);

export const PATCH = workspaceRoute<Params>(
  { permission: "manage_workspace", bucket: "workspace-settings", workspaceParam: "id" },
  async ({ request, actor }) =>
    NextResponse.json({ data: await updateWorkspaceSettings(db, actor, await readJson(request, WorkspaceSettingsSchema)) }),
);

/** Closes the workspace for everyone; see lib/workspace-closing.ts for what stays. */
export const DELETE = workspaceRoute<Params>(
  { permission: "own_workspace", bucket: "account-password", workspaceParam: "id" },
  async ({ request, params, actor }) => {
    const { confirm } = await readJson(request, z.object({ confirm: ConfirmSchema }).strict());
    await closeWorkspace(db, { ...actor, organizationId: params.id }, confirm);
    return NextResponse.json({ ok: true });
  },
);
