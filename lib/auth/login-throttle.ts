import { createHash } from "node:crypto";

import { countRequest, forgetRequests, isOverLimit } from "@/lib/request-counter";
import { networkOf } from "@/lib/security";

const MINUTE_MS = 60_000;

const LIMITS = {
  /** One address against any number of accounts. */
  address: { max: 100, windowMs: 15 * MINUTE_MS },
  /** One browser or address against one account. */
  caller: { max: 10, windowMs: 15 * MINUTE_MS },
  /** Everyone but the account's known browsers against one account. */
  account: { max: 50, windowMs: 15 * MINUTE_MS },
  /** Wrong codes after the right password; known browsers have a count of their own. */
  code: { max: 10, windowMs: 60 * MINUTE_MS },
} as const;

type Attempt = {
  email: string;
  /** Null when no proxy says where the request comes from. */
  address: string | null;
  /** Set for a browser that has signed in to this account before (lib/auth/known-device.ts). */
  device: string | null;
};

/** Counters hold a hash, so Redis does not become a list of addresses. */
export const hashEmail = (email: string) => createHash("sha256").update(email).digest("base64url");

const callerKey = ({ email, address, device }: Attempt) => `login:caller:${hashEmail(email)}:${device ? `device:${device}` : address ? networkOf(address) : "unknown"}`;

type Verdict = "allowed" | "refused" | "first-refusal";

const countAgainst = async (kind: keyof typeof LIMITS, key: string): Promise<Verdict> => {
  const { max, windowMs } = LIMITS[kind];
  const count = await countRequest(key, max, windowMs);
  if (!isOverLimit(count)) return "allowed";
  return count.remaining === -1 ? "first-refusal" : "refused";
};

/**
 * Counts one sign-in attempt before the password is checked, so parallel
 * guesses cannot slip through. Every address is counted the same way, whether
 * or not it has an account. Limits end by themselves after their window, and a
 * known browser is counted on its own: strangers can neither lock an account
 * for good nor keep its owner out.
 */
export const countLoginAttempt = async (attempt: Attempt): Promise<Verdict> => {
  const verdicts = await Promise.all([
    attempt.address ? countAgainst("address", `login:address:${networkOf(attempt.address)}`) : "allowed",
    countAgainst("caller", callerKey(attempt)),
    attempt.device ? "allowed" : countAgainst("account", `login:account:${hashEmail(attempt.email)}`),
  ]);
  return verdicts.find((verdict) => verdict === "first-refusal") ?? verdicts.find((verdict) => verdict === "refused") ?? "allowed";
};

/**
 * Counts a two-factor code that is about to be checked. Known browsers share one
 * count per account: resetting the password by email makes a browser known, and
 * must not give whoever reads that mailbox more guesses each time.
 */
export const countCodeAttempt = async ({ email, device }: Attempt): Promise<Verdict> =>
  countAgainst("code", `login:code:${hashEmail(email)}${device ? ":known" : ""}`);

/** Starts the caller's count over after a successful sign-in. */
export const clearLoginAttempts = (attempt: Attempt): Promise<void> => forgetRequests(callerKey(attempt), LIMITS.caller.windowMs);
