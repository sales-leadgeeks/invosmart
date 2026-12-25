import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { deleteRecurring, RecurringInputSchema, updateRecurring } from "@/lib/recurring/service";

type Params = { id: string };

export const GET = workspaceRoute<Params>({ permission: "read", bucket: "recurring" }, async ({ params, organizationId }) => {
  const schedule = await db.recurringInvoice.findFirst({ where: { id: params.id, organizationId: organizationId ?? "" } });
  if (!schedule) throw notFoundError("Recurring invoice");
  return NextResponse.json({ data: schedule });
});

export const PUT = workspaceRoute<Params>({ permission: "write", bucket: "recurring" }, async ({ request, actor, params }) =>
  NextResponse.json({ data: await updateRecurring(db, actor, params.id, await readJson(request, RecurringInputSchema)) }),
);

export const DELETE = workspaceRoute<Params>({ permission: "write", bucket: "recurring" }, async ({ actor, params }) => {
  await deleteRecurring(db, actor, params.id);
  return new NextResponse(null, { status: 204 });
});
