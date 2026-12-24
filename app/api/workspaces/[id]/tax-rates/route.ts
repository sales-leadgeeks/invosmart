import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createTaxRate, getWorkspaceSettings, TaxRateCreateSchema } from "@/lib/workspace-settings";

type Params = { id: string };

export const GET = workspaceRoute<Params>(
  { permission: "read", bucket: "workspace-settings", workspaceParam: "id", maxRequests: 60 },
  async ({ params }) => NextResponse.json({ data: (await getWorkspaceSettings(db, params.id)).taxRates }),
);

export const POST = workspaceRoute<Params>(
  { permission: "manage_workspace", bucket: "workspace-settings", workspaceParam: "id", maxRequests: 60 },
  async ({ request, actor }) =>
    NextResponse.json({ data: await createTaxRate(db, actor, await readJson(request, TaxRateCreateSchema)) }, { status: 201 }),
);
