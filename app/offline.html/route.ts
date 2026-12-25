import { createHash } from "node:crypto";

import { offlinePage } from "@/lib/pwa/offline-page";

/** Kept in Cache Storage by the service worker, so it is the same for everyone. */
export const dynamic = "force-static";

export const GET = () => {
  const html = offlinePage();
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  // A stored page cannot have a nonce, so its one script is named by its hash.
  const hash = createHash("sha256").update(script).digest("base64");
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "Content-Security-Policy": `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  });
};
