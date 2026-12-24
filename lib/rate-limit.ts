import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { clearRequestCounts, countRequest, isOverLimit } from "@/lib/request-counter";
import { getClientIp } from "@/lib/security";

/**
 * Requests per minute (or per window in WINDOWS) and bucket. Signed-in routes count per user, so people
 * behind one office address do not share a limit; the others count per address.
 */
const LIMITS: Record<string, number> = {
  // Anonymous
  auth: 10,
  "health-db": 10,
  "federation-events": 10,
  // One click on the share page sends up to 4 requests (SharePayButton retries
  // a `retry: true` answer 3 times), and payers behind one NAT share an address.
  "share-checkout": 20,
  // Work that is expensive to serve or that costs money per call
  "ai-drafts": 20,
  "ai-explain": 20,
  "ai-invoice-insight": 20,
  "ai-theme": 20,
  export: 20,
  "invoice-pdf": 60,
  "invoice-send-email": 30,
  receipts: 60,
  // Routes that ask for the current password again
  "account-password": 10,
};
/** Minutes, for buckets that count over more than one. */
const WINDOWS: Record<string, number> = { "account-password": 15 };
/** Everyday reads and writes of the app: far above what a person does by hand. */
const DEFAULT_USER_LIMIT = 240;
const DEFAULT_ADDRESS_LIMIT = 30;

/** One IPv6 customer gets a whole /64, so the addresses inside it count as one. */
const network = (address: string): string => {
  const ip = address.replace(/^::ffff:(?=\d+\.)/i, "");
  if (!ip.includes(":")) return ip;
  return [...ip.split("::")[0].split(":"), "0", "0", "0", "0"].slice(0, 4).join(":");
};

type RateLimitOptions = {
  /** Set it on every route that knows who is calling. */
  userId?: string;
  maxRequests?: number;
};

export const tooManyRequests = (resetAt: number): Response =>
  NextResponse.json(
    { error: "Too many requests. Please try again later.", code: "RATE_LIMITED" },
    { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))) } },
  );

/** The 429 response when the caller is over the limit of `bucket`, else null. */
export const rateLimit = async (
  request: NextRequest,
  bucket: string,
  { userId, maxRequests }: RateLimitOptions = {},
): Promise<Response | null> => {
  const caller = userId ? `user:${userId}` : `ip:${network(getClientIp(request))}`;
  const limit = maxRequests ?? LIMITS[bucket] ?? (userId ? DEFAULT_USER_LIMIT : DEFAULT_ADDRESS_LIMIT);
  const count = await countRequest(`app:${bucket}:${caller}`, limit, (WINDOWS[bucket] ?? 1) * 60_000);
  return isOverLimit(count) ? tooManyRequests(count.resetAt) : null;
};

export const clearRateLimiters = clearRequestCounts;
