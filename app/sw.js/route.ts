import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Rendered once per build. The build stamp changes the file with every
 * deployment, which is how an open app notices that there is a new version.
 */
export const dynamic = "force-static";

export async function GET() {
  const source = await readFile(join(process.cwd(), "lib/pwa/service-worker.js"), "utf8");
  return new Response(source.replace("__BUILD__", Date.now().toString(36)), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
