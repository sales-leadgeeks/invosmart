import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { CategoryUpdateSchema, deleteCategory, updateCategory } from "@/lib/expenses/categories";

type Params = { id: string };

/** Renames, archives or restores a category. */
export const PATCH = workspaceRoute<Params>({ permission: "write", bucket: "expenses" }, async ({ request, actor, params }) =>
  NextResponse.json({ data: await updateCategory(db, actor, params.id, await readJson(request, CategoryUpdateSchema)) }),
);

export const DELETE = workspaceRoute<Params>({ permission: "write", bucket: "expenses" }, async ({ actor, params }) => {
  await deleteCategory(db, actor, params.id);
  return NextResponse.json({ data: { id: params.id } });
});
