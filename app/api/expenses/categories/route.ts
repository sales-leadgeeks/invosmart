import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { CategoryCreateSchema, createCategory } from "@/lib/expenses/categories";

export const POST = workspaceRoute({ permission: "write", bucket: "expenses" }, async ({ request, actor }) =>
  NextResponse.json({ data: await createCategory(db, actor, await readJson(request, CategoryCreateSchema)) }, { status: 201 }),
);
