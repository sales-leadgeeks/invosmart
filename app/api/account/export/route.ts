import { accountRoute } from "@/lib/api/account-route";
import { exportAccount } from "@/lib/auth/account-export";
import { db } from "@/lib/db";

/** Everything stored about the signed-in person, as JSON. */
export const GET = accountRoute("export", async ({ actor }) => {
  const data = await exportAccount(db, actor);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="account-export-${data.exportedAt.slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
});
