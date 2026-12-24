import { after } from "next/server";

import { logger } from "@/lib/logger";

const TIMEOUT_MS = 5_000;

type Details = Record<string, string | number | null | undefined>;

const post = async (channel: string, url: string, body: unknown): Promise<void> => {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) logger.warn("Operator alert was refused", { channel, status: response.status });
  } catch (error) {
    logger.warn("Operator alert could not be sent", { channel, error });
  }
};

/**
 * Tells the operators of this deployment about an automated action or an
 * outage, in Discord and Slack when their webhooks are configured. It never
 * throws: an alert must not undo what it reports.
 */
export const sendOperatorAlert = async (title: string, details: Details = {}): Promise<void> => {
  const discord = process.env.DISCORD_WEBHOOK_URL;
  const slack = process.env.SLACK_WEBHOOK_URL;
  const lines = Object.entries(details)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([name, value]) => `${name}: ${value}`);
  const text = [`InvoSmart: ${title}`, ...lines].join("\n");
  const deliveries = Promise.all([
    // Without allowed_mentions an address in the text could ping a whole server.
    ...(discord ? [post("discord", discord, { content: text.slice(0, 2_000), allowed_mentions: { parse: [] } })] : []),
    ...(slack ? [post("slack", slack, { text })] : []),
  ]);
  try {
    after(deliveries);
  } catch {
    // No request to outlive (a script or a test): wait here instead.
    await deliveries;
  }
};
