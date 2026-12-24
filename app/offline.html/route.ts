import { offlinePage } from "@/lib/pwa/offline-page";

/** Kept in Cache Storage by the service worker, so it is the same for everyone. */
export const dynamic = "force-static";

export const GET = () =>
  new Response(offlinePage(), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
