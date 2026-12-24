import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { getRevenueInsight } from "@/lib/analytics";
import { rateLimit } from "@/lib/rate-limit";
import { enforceHttps } from "@/lib/security";
import { authOptions } from "@/server/auth";
import { withSpan } from "@/lib/tracing";
import { canReadWorkspace, resolveWorkspaceContextForRequest, workspaceScope } from "@/lib/workspaces";

const unauthorized = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });

const revenueHandler = async (request: NextRequest) => {
  const httpsCheck = enforceHttps(request);
  if (httpsCheck) {
    return httpsCheck;
  }

  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return unauthorized();
  }

  const limited = await rateLimit(request, "insight", { userId: session.user.id });
  if (limited) return limited;

  const workspace = await resolveWorkspaceContextForRequest(request, session);
  if (!workspace || !canReadWorkspace(workspace)) return NextResponse.json({ error: "Workspace access denied" }, { status: 403 });
  const data = await getRevenueInsight(workspaceScope(workspace), request.nextUrl?.searchParams?.get("currency"));

  return NextResponse.json(data);
};

export const GET = withSpan("api.insight.revenue", revenueHandler, {
  op: "http.server",
  attributes: { "api.operation": "revenue_insight" },
});
