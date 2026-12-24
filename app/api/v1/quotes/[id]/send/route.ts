import { ApiQuoteSendSchema } from "@/lib/api-v1/resources";
import { apiRoute, readApiJson } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { sendQuote } from "@/lib/quotes/document";
import { markQuoteSent } from "@/lib/quotes/service";
import { quoteLink } from "@/lib/quotes/share";

/** Sends the quote and answers with the link the client opens. */
export const POST = apiRoute<{ id: string }>({ scopes: ["quotes:write"], bucket: "quotes:send" }, async ({ request, params, actor }) => {
  const { email, to } = await readApiJson(request, ApiQuoteSendSchema);
  const { id, sentAt, sentTo } = email ? await sendQuote(db, actor, params.id, to) : await markQuoteSent(db, actor, params.id);
  return { data: { id, sentAt, sentTo, url: quoteLink(id) } };
});
