import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Links that open one document or page without an account. The token is
 * stateless: a payload and its HMAC. Whoever has the link has the access, so
 * every token names one resource, expires, and carries a version that ends it
 * early where the resource supports that.
 */
const LOCAL_SECRET = "invosmart-local-invoice-share-secret";

const linkSecret = () => {
  const configured = process.env.INVOICE_SHARE_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim();
  if (configured) return configured;
  // A development fallback keeps local previews and tests usable. Production
  // must always provide a secret so links cannot be forged after deployment.
  if (process.env.NODE_ENV === "production") {
    throw new Error("INVOICE_SHARE_SECRET or NEXTAUTH_SECRET must be configured in production");
  }
  return LOCAL_SECRET;
};

/**
 * Throws when no secret is configured in production. Reading a token swallows
 * that error, so callers that must tell "misconfigured" (503) apart from "bad
 * token" (404) call this first.
 */
export const assertLinkSecretConfigured = (): void => {
  linkSecret();
};

const sign = (payload: string) => createHmac("sha256", linkSecret()).update(payload).digest("base64url");

export const signPayload = (payload: Record<string, unknown>): string => {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded)}`;
};

/** The payload of a token with a valid signature; null for anything else. */
export const readSignedPayload = (token: string | null | undefined): Record<string, unknown> | null => {
  if (!token) return null;
  try {
    const [payload, signature, ...rest] = token.split(".");
    if (!payload || !signature || rest.length > 0) return null;
    const expected = Buffer.from(sign(payload), "base64url");
    const received = Buffer.from(signature, "base64url");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

export type LinkKind = "quote" | "portal";
export type LinkTarget = { kind: LinkKind; id: string; /** Raised to end existing links. */ version?: number };

const DAY = 24 * 60 * 60;
const seconds = (now: Date) => Math.floor(now.getTime() / 1000);

export const createLinkToken = ({ kind, id, version = 1 }: LinkTarget, days: number, now = new Date()): string =>
  signPayload({ v: 2, k: kind, id, ver: version, exp: seconds(now) + Math.ceil(days) * DAY });

/** True when the token was made for exactly this target and has not expired. */
export const verifyLinkToken = (token: string | null | undefined, { kind, id, version = 1 }: LinkTarget, now = new Date()): boolean => {
  const payload = readSignedPayload(token);
  return (
    payload?.v === 2 &&
    payload.k === kind &&
    payload.id === id &&
    payload.ver === version &&
    typeof payload.exp === "number" &&
    payload.exp > seconds(now)
  );
};
