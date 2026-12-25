// Dictionaries and lookup, without React: usable from server components, route
// handlers, emails, PDFs and cron jobs. Client components use useTranslation()
// from ./context.
import enDictionary from "./locales/en.json";
import idDictionary from "./locales/id.json";

export type Locale = "en" | "id";

export const LOCALES: readonly Locale[] = ["en", "id"];
export const DEFAULT_LOCALE: Locale = "en";

/** Holds the reader's language, so the server renders it on the first request. */
export const LOCALE_COOKIE = "invosmart.locale";

/** BCP 47 tag used for Intl date and number formatting. */
export const INTL_LOCALES: Record<Locale, string> = { en: "en-GB", id: "id-ID" };

type Dictionary = typeof enDictionary;

type LeafPaths<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : LeafPaths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Every key of the English dictionary, so a typo in t("...") fails the typecheck. */
export type MessageKey = LeafPaths<Dictionary>;

export type MessageParams = Record<string, string | number>;

export type Translate = (key: MessageKey, params?: MessageParams) => string;

export const dictionaries: Record<Locale, Record<string, unknown>> = {
  en: enDictionary,
  id: idDictionary,
};

export const isValidLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (LOCALES as readonly string[]).includes(value);

/** Traverses a nested object by dot-separated path (e.g. "settings.language.title"). */
export function getNestedValue(obj: unknown, path: string): string | undefined {
  let current: unknown = obj;
  for (const part of path.split(".")) {
    if (!current || typeof current !== "object" || !Object.hasOwn(current, part)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

/**
 * Fills {{name}} or {name} placeholders in one pass, so a value that itself
 * contains braces or "$&" is inserted as is. Unknown placeholders stay visible.
 */
export function interpolateParams(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}|\{(\w+)\}/g, (match, double?: string, single?: string) => {
    const name = double ?? single ?? "";
    return Object.hasOwn(params, name) ? String(params[name]) : match;
  });
}

/** Resolves a key in `locale`, then in the default locale, then returns the key itself. */
export function getTranslation(locale: Locale, key: string, params?: MessageParams): string {
  const value =
    getNestedValue(dictionaries[locale], key) ?? getNestedValue(dictionaries[DEFAULT_LOCALE], key);
  return value === undefined ? key : interpolateParams(value, params);
}

export const createTranslator =
  (locale: Locale): Translate =>
  (key, params) =>
    getTranslation(locale, key, params);

type CountKey = { [K in MessageKey]: K extends `${infer Base}.other` ? Base : never }[MessageKey];

/** Picks `<key>.one` or `<key>.other`; Indonesian does not inflect for number. */
export const translateCount = (locale: Locale, key: CountKey, count: number, params?: MessageParams): string =>
  getTranslation(locale, `${key}.${locale === "en" && count === 1 ? "one" : "other"}`, { count, ...params });
