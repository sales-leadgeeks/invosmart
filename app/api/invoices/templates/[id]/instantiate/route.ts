import { NextResponse } from "next/server";
import { z } from "zod";

import { readOptionalJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { instantiateTemplate } from "@/lib/invoices/templates";
import { InvoiceFormSchema } from "@/lib/schemas";
import { withTiming } from "@/middleware/withTiming";

const InstantiateSchema = z.object({
  client: InvoiceFormSchema.shape.client.optional(),
  notes: InvoiceFormSchema.shape.notes,
  dueAt: InvoiceFormSchema.shape.dueAt.optional(),
});

const postInstantiate = workspaceRoute<{ id: string }>(
  { permission: "write", bucket: "templates" },
  async ({ request, actor, params }) => {
    const input = await readOptionalJson(request, InstantiateSchema);
    return NextResponse.json({ data: await instantiateTemplate(db, actor, params.id, input) }, { status: 201 });
  },
);

export const POST = withTiming(postInstantiate);
