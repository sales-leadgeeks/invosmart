import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const LIFETIME_SECONDS = 180 * 24 * 60 * 60;

type Account = { id: string; sessionVersion: number };

/** `__Host-` needs Secure, which local development over http cannot use. */
const cookieName = () => (process.env.NODE_ENV === "production" ? "__Host-invosmart-device" : "invosmart-device");

const sign = ({ id, sessionVersion }: Account, nonce: string, secret: string) =>
  createHmac("sha256", secret).update(`known-device:${id}:${sessionVersion}:${nonce}`).digest("base64url");

const equal = (left: string, right: string) => {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Marks this browser as one that has signed in to the account. It grants
 * nothing by itself; sign-in throttling uses it to tell the owner's browser
 * from strangers who guess the password, so they cannot lock the owner out.
 * Ending all sessions voids it, too.
 */
export const rememberDevice = async (account: Account): Promise<void> => {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return;
  const nonce = randomBytes(16).toString("base64url");
  (await cookies()).set(cookieName(), `${nonce}.${sign(account, nonce, secret)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: LIFETIME_SECONDS,
  });
};

/** An id of this browser when it has signed in to the account before, else null. */
export const knownDevice = async (account: Account | null): Promise<string | null> => {
  const secret = process.env.NEXTAUTH_SECRET;
  const [nonce, signature] = (await cookies()).get(cookieName())?.value.split(".") ?? [];
  if (!account || !secret || !nonce || !signature) return null;
  return equal(signature, sign(account, nonce, secret)) ? nonce : null;
};
