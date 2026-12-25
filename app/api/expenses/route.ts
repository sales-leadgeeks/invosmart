import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createExpense, ExpenseCreateSchema } from "@/lib/expenses/service";

export const POST = workspaceRoute({ permission: "write", bucket: "expenses" }, async ({ request, actor }) =>
  NextResponse.json({ data: await createExpense(db, actor, await readJson(request, ExpenseCreateSchema)) }, { status: 201 }),
);
