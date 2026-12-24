import { Resend } from "resend";

import { classifyEmailFailure } from "@/lib/invoice-delivery";

type Env = Record<string, string | undefined>;

/** Without a key and a sender address nothing can be sent; features that need email say so. */
export const isEmailConfigured = (env: Env = process.env): boolean => Boolean(env.RESEND_API_KEY?.trim() && env.RESEND_FROM_EMAIL?.trim());

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Sending twice with the same key delivers once. */
  idempotencyKey: string;
  /** Come back with Resend's delivery webhooks. */
  tags?: Array<{ name: string; value: string }>;
};

export type EmailResult =
  | { ok: true; messageId: string }
  | { ok: false; code: "not_configured" | "rejected" | "unreachable"; reason: string; retryable: boolean; statusCode?: number };

let client: { key: string; resend: Resend } | null = null;

const resendFor = (key: string): Resend => {
  if (client?.key !== key) client = { key, resend: new Resend(key) };
  return client.resend;
};

/** Sends one email through Resend. Expected failures are returned, not thrown. */
export const sendEmail = async ({ idempotencyKey, ...message }: EmailMessage, env: Env = process.env): Promise<EmailResult> => {
  if (!isEmailConfigured(env)) return { ok: false, code: "not_configured", reason: "Email is not configured", retryable: false };
  try {
    const { data, error } = await resendFor(env.RESEND_API_KEY!.trim()).emails.send({ from: env.RESEND_FROM_EMAIL!.trim(), ...message }, { idempotencyKey });
    if (data?.id) return { ok: true, messageId: data.id };
    return { ok: false, code: "rejected", ...classifyEmailFailure(error ?? new Error("Resend did not return a message id")) };
  } catch (error) {
    return { ok: false, code: "unreachable", ...classifyEmailFailure(error) };
  }
};
