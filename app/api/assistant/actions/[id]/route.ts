import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { confirmAction, dismissAction } from "@/lib/assistant/chat";
import { loadContext } from "@/lib/assistant/context";
import { db } from "@/lib/db";
import { getRequestI18n } from "@/lib/i18n/request";
import { requireOrganization } from "@/lib/workspace-settings";

type Params = { id: string };

export const maxDuration = 60;

/** The member confirms a proposal: it runs now, once. */
export const POST = workspaceRoute<Params>({ permission: "write", bucket: "assistant-actions", maxRequests: 30 }, async ({ request, actor, params }) => {
  const context = await loadContext(
    db,
    { ...actor, organizationId: requireOrganization(actor), source: "assistant" },
    { locale: getRequestI18n(request).locale, canWrite: true },
  );
  return NextResponse.json({ data: await confirmAction(context, params.id) });
});

export const DELETE = workspaceRoute<Params>({ permission: "read", bucket: "assistant-actions", maxRequests: 30 }, async ({ actor, params }) =>
  NextResponse.json({ data: await dismissAction(db, { userId: actor.userId, organizationId: requireOrganization(actor) }, params.id) }),
);
