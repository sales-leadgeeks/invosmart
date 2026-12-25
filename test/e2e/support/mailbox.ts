// The emails the app handed to the provider stub, by recipient: what a person
// would find in their inbox. Local runs only (staging has no stub).
import { expect, type APIRequestContext } from "@playwright/test";

import { E2E_STUB_URL } from "../playwright.env";
import { csrfHeaders, uniqueForwardedFor } from "./auth";

export type Email = { to: string; subject: string; html: string; text: string };

const inboxUrl = (to: string) => `${E2E_STUB_URL}/__requests?to=${encodeURIComponent(to)}`;

export async function emailsTo(request: APIRequestContext, to: string): Promise<Email[]> {
  const entries = (await (await request.get(inboxUrl(to))).json()) as Array<{ json: Email }>;
  return entries.map(({ json }) => json);
}

/** Forgets the emails to one address, so a test that counts emails sees only its own. */
export async function clearInbox(request: APIRequestContext, to: string): Promise<void> {
  await request.delete(inboxUrl(to));
}

/** The app link in the newest email to `to` that leads to `path`; waits for it, since the app sends after it has answered. */
export async function emailedLink(request: APIRequestContext, to: string, path: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const links = (await emailsTo(request, to)).flatMap(({ text }) => text.match(/https?:\/\/\S+/g) ?? []);
        link = links.filter((candidate) => new URL(candidate).pathname === path).at(-1);
        return link;
      },
      { message: `email to ${to} with a link to ${path}`, intervals: [50, 100, 250, 500] },
    )
    .toBeTruthy();
  return link!;
}

/** Confirms a newly registered address the way its owner would, minus the browser. */
export async function confirmEmailAddress(request: APIRequestContext, email: string): Promise<void> {
  const token = new URL(await emailedLink(request, email, "/auth/verify")).searchParams.get("token");
  const response = await request.post("/api/account/email/confirm", {
    headers: { "x-forwarded-for": uniqueForwardedFor(), ...(await csrfHeaders(request)) },
    data: { token },
  });
  if (!response.ok()) throw new Error(`confirm ${email} -> ${response.status()}: ${await response.text()}`);
  await clearInbox(request, email);
}
