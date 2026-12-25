import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { localeOf } from "@/lib/i18n/negotiate";
import { suggestColor } from "@/lib/theme/suggest";
import { getWorkspaceSettings, requireOrganization } from "@/lib/workspace-settings";

const RequestSchema = z.object({ mode: z.enum(["light", "dark"]) }).strict();

export const POST = workspaceRoute({ permission: "read", bucket: "ai-theme" }, async ({ request, actor }) => {
  const { mode } = await readJson(request, RequestSchema);
  const { name } = await getWorkspaceSettings(db, requireOrganization(actor));
  return NextResponse.json({ data: await suggestColor({ name, mode, locale: localeOf(request) }) });
});
