import { headers } from "next/headers";

import { redact, serializeError } from "./redact";
import { REQUEST_ID_HEADER } from "./request-id";

/**
 * Server logging: one JSON object per line in production, one readable line
 * elsewhere. The message says what happened and stays constant; everything that
 * varies goes into the fields, which are redacted (lib/redact.ts).
 */
type Level = "info" | "warn" | "error";

type LogFields = Record<string, unknown> & {
  /** The caught value; written as name, code, message and stack. */
  error?: unknown;
};

const SINK = { info: "log", warn: "warn", error: "error" } as const;

const formatLine = (level: Level, message: string, fields: Record<string, unknown>): string => {
  if (process.env.NODE_ENV === "production") {
    return JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
  }
  const { error, ...rest } = fields as { error?: { stack?: string[] } };
  const { stack, ...summary } = error ?? {};
  const details = Object.entries({ ...rest, ...(error ? { error: summary } : {}) })
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`);
  return [`[${level}] ${message}`, ...details].join(" ") + (stack ?? []).map((frame) => `\n    ${frame}`).join("");
};

const write = (level: Level, message: string, { error, ...fields }: LogFields = {}) => {
  const entry = {
    ...(redact(fields) as Record<string, unknown>),
    ...(error === undefined ? {} : { error: serializeError(error) }),
  };
  const emit = (requestId?: string | null) =>
    console[SINK[level]](formatLine(level, message, { ...(requestId ? { requestId } : {}), ...entry }));
  try {
    void headers().then(
      (list) => emit(list.get(REQUEST_ID_HEADER)),
      () => emit(),
    );
  } catch {
    // Module load, scripts and tests run outside a request.
    emit();
  }
};

export const logger = {
  info: (message: string, fields?: LogFields) => write("info", message, fields),
  warn: (message: string, fields?: LogFields) => write("warn", message, fields),
  error: (message: string, fields?: LogFields) => write("error", message, fields),
};
