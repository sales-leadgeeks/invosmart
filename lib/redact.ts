/** Removes secrets and personal data from what is written to logs. */
export const REDACTED = "[redacted]";

const SENSITIVE_KEY =
  /pass(word|wd)|secret|token|authorization|cookie|signature|credential|api[-_]?key|email|recipient|phone|address|^ip$/i;

const SENSITIVE_TEXT: Array<[RegExp, string]> = [
  // user:password@ in connection strings
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, `$1${REDACTED}@`],
  [/[^\s@"'<>()[\]{},;:=]+@[^\s@"'<>()[\]{},;:=]+\.[a-z]{2,}/gi, "[email]"],
  // Signed links and OAuth callbacks
  [/([?&#](?:access_token|token|signature|key|secret|code|state|session)=)[^&#\s"']+/gi, `$1${REDACTED}`],
  [/(https:\/\/(?:hooks\.slack\.com|discord(?:app)?\.com)\/)[^\s"']+/gi, `$1${REDACTED}`],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, `$1 ${REDACTED}`],
  // Provider and InvoSmart keys: sk_live_…, whsec_…, inv_live_…, SB-Mid-server-…, xoxb-…
  [/\b(?:[spr]k_(?:live|test)|whsec|re|phc|phx|inv_live|(?:SB-)?Mid-(?:server|client)|xox[a-z]|sk)[-_][\w-]{8,}/g, REDACTED],
  [/\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]+)?/g, REDACTED],
];

const MAX_DEPTH = 5;
const MAX_ITEMS = 50;
/** Keeps a log line readable and the patterns fast when a message quotes a whole file. */
const MAX_TEXT = 2_000;

export const redactText = (text: string): string =>
  SENSITIVE_TEXT.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text,
  );

/** An address without its query, fragment and long path parts, which are signed links. */
export const redactUrl = (url: string): string => url.replace(/[?#][\s\S]*$/, "").replace(/[\w.~-]{40,}/g, REDACTED);

export const redact = (value: unknown, depth = 0): unknown => {
  if (typeof value === "string") return redactText(value);
  if (typeof value === "bigint") return String(value);
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return serializeError(value);
  if (depth >= MAX_DEPTH) return "[nested]";
  if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map((item) => redact(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) && item !== null && item !== undefined ? REDACTED : redact(item, depth + 1),
    ]),
  );
};

/** Prisma messages quote query arguments (names, addresses, amounts): keep only the code. */
const isPrismaError = (error: Error) => error.name.startsWith("PrismaClient");

export const serializeError = (error: unknown): Record<string, unknown> => {
  if (!(error instanceof Error)) return { name: typeof error, message: redact(error) };
  const { code, digest } = error as { code?: unknown; digest?: unknown };
  const frames = (error.stack ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at "))
    .slice(0, 8);
  return {
    name: error.name,
    ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
    ...(typeof digest === "string" ? { digest } : {}),
    ...(isPrismaError(error) ? {} : { message: redactText(error.message) }),
    ...(frames.length > 0 ? { stack: frames } : {}),
  };
};
