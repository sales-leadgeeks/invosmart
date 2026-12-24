import { NextResponse, type NextRequest } from "next/server";

import { platformAdminRoute } from "@/lib/api/platform-route";
import { requireFederationBearer } from "@/lib/federation/auth";
import { federationState } from "@/lib/federation/bus";
import { shareReport } from "@/lib/federation/sync";
import { rateLimit } from "@/lib/rate-limit";

/** Lets a peer check that this deployment is reachable and accepts its token. It learns nothing else. */
export const GET = async (request: NextRequest): Promise<Response> => {
  const limited = await rateLimit(request, "federation-status");
  if (limited) return limited;
  return requireFederationBearer(request) ?? NextResponse.json({ state: federationState() }, { headers: { "Cache-Control": "no-store" } });
};

/** An operator sends this deployment's report to its peers. */
export const POST = platformAdminRoute("federation-share", async () => NextResponse.json({ data: { peers: await shareReport() } }));
