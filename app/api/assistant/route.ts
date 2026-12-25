import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { askAssistant, clearConversation, MAX_MESSAGE_LENGTH } from "@/lib/assistant/chat";
import { loadContext } from "@/lib/assistant/context";
import { db } from "@/lib/db";
import { getRequestI18n } from "@/lib/i18n/request";
import { requireOrganization } from "@/lib/workspace-settings";

/** Several model calls, each limited by AI_REQUEST_TIMEOUT_MS. */
export const maxDuration = 120;

const options = { permission: "read", bucket: "ai-assistant" } as const;
const QuestionSchema = z.object({ message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) }).strict();

/** Asks the assistant. It only looks things up; a change comes back as a proposal to confirm. */
export const POST = workspaceRoute(options, async ({ request, actor, can }) => {
  const { message } = await readJson(request, QuestionSchema);
  const { locale, t } = getRequestI18n(request);
  const context = await loadContext(db, { ...actor, organizationId: requireOrganization(actor), source: "assistant" }, { locale, canWrite: can("write") });
  return NextResponse.json({ data: await askAssistant(context, message, t("assistant.proposal")) });
});

export const DELETE = workspaceRoute(options, async ({ actor }) => {
  await clearConversation(db, { userId: actor.userId, organizationId: requireOrganization(actor) });
  return new NextResponse(null, { status: 204 });
});
