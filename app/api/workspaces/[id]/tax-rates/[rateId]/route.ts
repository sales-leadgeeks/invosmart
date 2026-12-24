import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { archiveTaxRate, TaxRateUpdateSchema, updateTaxRate } from "@/lib/workspace-settings";

type Params = { id: string; rateId: string };

const options = { permission: "manage_workspace", bucket: "workspace-settings", workspaceParam: "id", maxRequests: 60 } as const;

export const PATCH = workspaceRoute<Params>(options, async ({ request, actor, params }) =>
  NextResponse.json({ data: await updateTaxRate(db, actor, params.rateId, await readJson(request, TaxRateUpdateSchema)) }),
);

/** Archives the rate; documents keep their own copy of it. */
export const DELETE = workspaceRoute<Params>(options, async ({ actor, params }) => {
  await archiveTaxRate(db, actor, params.rateId);
  return new NextResponse(null, { status: 204 });
});
