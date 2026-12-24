import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { deleteExpense, ExpenseUpdateSchema, updateExpense } from "@/lib/expenses/service";

type Params = { id: string };

export const PUT = workspaceRoute<Params>({ permission: "write", bucket: "expenses" }, async ({ request, actor, params }) =>
  NextResponse.json({ data: await updateExpense(db, actor, params.id, await readJson(request, ExpenseUpdateSchema)) }),
);

export const DELETE = workspaceRoute<Params>({ permission: "write", bucket: "expenses" }, async ({ actor, params }) => {
  await deleteExpense(db, actor, params.id);
  return NextResponse.json({ data: { id: params.id } });
});
