import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createTemplate, listTemplates, parseTemplateListQuery } from "@/lib/invoices/templates";
import { InvoiceTemplateCreateSchema } from "@/lib/schemas";
import { withTiming } from "@/middleware/withTiming";

const getTemplates = workspaceRoute({ permission: "read", bucket: "templates" }, async ({ request, scope }) => {
  const query = parseTemplateListQuery({ pageSize: "100", ...Object.fromEntries(request.nextUrl.searchParams) });
  const { templates, pagination } = await listTemplates(db, scope, query);
  return NextResponse.json({ data: templates, pagination });
});

const postTemplate = workspaceRoute({ permission: "write", bucket: "templates" }, async ({ request, actor }) => {
  const template = await createTemplate(db, actor, await readJson(request, InvoiceTemplateCreateSchema));
  return NextResponse.json({ data: template }, { status: 201 });
});

export const GET = withTiming(getTemplates, { metricName: "api_templates_get_latency" });
export const POST = withTiming(postTemplate, { metricName: "api_templates_post_latency" });
