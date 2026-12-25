import { E2E_PROVIDER_BASE_URL_ENV, parseE2eProviderBaseUrl } from "@/lib/payments/e2e-provider-base";

/**
 * WhatsApp Cloud API (Meta). Businesses may start a conversation only with a
 * template that Meta approved, so reminders use one, in Indonesian and English.
 */
type Env = Record<string, string | undefined>;

export type WhatsAppConfig = { accessToken: string; phoneNumberId: string; template: string; apiVersion: string };

const DEFAULT_API_VERSION = "v26.0";
const TIMEOUT_MS = 10_000;

/** Null unless every required value is set: the channel is then off everywhere. */
export const whatsAppConfig = (env: Env = process.env): WhatsAppConfig | null => {
  const [accessToken, phoneNumberId, template] = [env.WHATSAPP_ACCESS_TOKEN, env.WHATSAPP_PHONE_NUMBER_ID, env.WHATSAPP_REMINDER_TEMPLATE].map((value) => value?.trim());
  if (!accessToken || !phoneNumberId || !template) return null;
  return { accessToken, phoneNumberId, template, apiVersion: env.WHATSAPP_API_VERSION?.trim() || DEFAULT_API_VERSION };
};

const INDONESIA = "62";

/** Digits with a country code. A number that starts with 0 is read as Indonesian. */
export const toWhatsAppNumber = (phone: string | null | undefined): string | null => {
  const value = phone?.trim() ?? "";
  // An extension or a second number would silently end up in the digits.
  if (!/^\+?[\d\s().-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  const number = value.startsWith("+") ? digits : digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? `${INDONESIA}${digits.slice(1)}` : digits;
  return /^[1-9]\d{7,14}$/.test(number) ? number : null;
};

export type WhatsAppResult = { ok: true; messageId: string } | { ok: false; code: string; message: string; retryable: boolean };

/** Rate limits and temporary failures; everything else fails again in the same way. */
const RETRYABLE_CODES = new Set([1, 2, 4, 17, 80007, 130429, 131000, 131016, 131048, 131056, 133004]);

type GraphResponse = { messages?: Array<{ id?: string }>; error?: { code?: number; message?: string } };

const baseUrl = (env: Env): string => {
  const stub = parseE2eProviderBaseUrl(env[E2E_PROVIDER_BASE_URL_ENV]);
  return stub ? `${stub.origin}/whatsapp` : "https://graph.facebook.com";
};

export const sendWhatsAppTemplate = async (
  config: WhatsAppConfig,
  { to, language, parameters }: { to: string; language: string; parameters: string[] },
  env: Env = process.env,
): Promise<WhatsAppResult> => {
  let response: Response;
  try {
    response = await fetch(`${baseUrl(env)}/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "template",
        template: {
          name: config.template,
          language: { code: language },
          components: [{ type: "body", parameters: parameters.map((text) => ({ type: "text", text })) }],
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return { ok: false, code: "whatsapp_unreachable", message: error instanceof Error ? error.message.slice(0, 200) : "Request failed", retryable: true };
  }
  const body = (await response.json().catch(() => null)) as GraphResponse | null;
  const messageId = body?.messages?.[0]?.id;
  if (response.ok && messageId) return { ok: true, messageId };
  const code = body?.error?.code;
  return {
    ok: false,
    code: code ? `whatsapp_${code}` : `whatsapp_http_${response.status}`,
    message: (body?.error?.message ?? `HTTP ${response.status}`).slice(0, 200),
    retryable: response.status === 429 || response.status >= 500 || (code !== undefined && RETRYABLE_CODES.has(code)),
  };
};
