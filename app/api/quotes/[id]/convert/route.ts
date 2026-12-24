import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { convertQuote } from "@/lib/quotes/service";

/** 201 with the new draft invoice, or 200 with the one that already exists. */
export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "quotes" }, async ({ actor, params }) => {
  const { invoice, created } = await convertQuote(db, actor, params.id);
  return NextResponse.json({ data: invoice }, { status: created ? 201 : 200 });
});
