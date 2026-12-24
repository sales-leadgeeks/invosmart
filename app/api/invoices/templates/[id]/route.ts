import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { deleteTemplate, findTemplate, updateTemplate } from "@/lib/invoices/templates";
import { InvoiceTemplateUpdateSchema } from "@/lib/schemas";
import { withTiming } from "@/middleware/withTiming";

type Params = { id: string };

const getTemplate = workspaceRoute<Params>({ permission: "read", bucket: "templates" }, async ({ actor, params }) =>
  NextResponse.json({ data: await findTemplate(db, actor, params.id) }),
);

const putTemplate = workspaceRoute<Params>({ permission: "write", bucket: "templates" }, async ({ request, actor, params }) =>
  NextResponse.json({ data: await updateTemplate(db, actor, params.id, await readJson(request, InvoiceTemplateUpdateSchema)) }),
);

const removeTemplate = workspaceRoute<Params>({ permission: "write", bucket: "templates" }, async ({ actor, params }) => {
  await deleteTemplate(db, actor, params.id);
  return NextResponse.json({ message: "Template deleted", success: true });
});

export const GET = withTiming(getTemplate);
export const PUT = withTiming(putTemplate);
export const DELETE = withTiming(removeTemplate);
