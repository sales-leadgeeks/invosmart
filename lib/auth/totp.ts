import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Time-based one-time passwords (RFC 6238) with the settings every
 * authenticator app supports: SHA-1, 6 digits, a new code every 30 seconds.
 */
const DIGITS = 6;
const STEP_MS = 30_000;
/** Steps accepted before and after the current one, for clocks that are off. */
const WINDOW = 1;
const SECRET_BYTES = 20;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const toBase32 = (bytes: Uint8Array): string => {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((chunk) => BASE32[parseInt(chunk.padEnd(5, "0"), 2)]).join("");
};

export const fromBase32 = (text: string): Buffer => {
  let bits = "";
  for (const character of text) bits += BASE32.indexOf(character).toString(2).padStart(5, "0");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
};

/** The code for one time step (RFC 4226). */
export const codeAt = (key: Uint8Array, step: number, digits = DIGITS): string => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
};

export const stepAt = (now: number): number => Math.floor(now / STEP_MS);

export const createTotpSecret = (): string => toBase32(randomBytes(SECRET_BYTES));

/** The time step `code` belongs to, or null when it is not a current code. */
export const matchTotp = (secret: string, code: string, now: number = Date.now()): number | null => {
  if (!/^\d{6}$/.test(code)) return null;
  const key = fromBase32(secret);
  const current = stepAt(now);
  let match: number | null = null;
  for (let step = current - WINDOW; step <= current + WINDOW; step += 1) {
    if (timingSafeEqual(Buffer.from(codeAt(key, step)), Buffer.from(code))) match = step;
  }
  return match;
};

/** What the QR code contains. */
export const totpUri = (secret: string, account: string): string =>
  `otpauth://totp/${encodeURIComponent(`InvoSmart:${account}`)}?${new URLSearchParams({ secret, issuer: "InvoSmart" })}`;
