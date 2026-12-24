const AFTER_SIGN_IN = "/app/dashboard";

/** Where to go after signing in: a page of this app, or the dashboard when `value` is anything else. */
export const callbackPath = (value: string | undefined, appOrigin: string | undefined = process.env.NEXTAUTH_URL): string => {
  if (!value) return AFTER_SIGN_IN;
  try {
    const base = new URL(appOrigin || "http://localhost:3000");
    const url = new URL(value, base);
    return url.origin === base.origin && !url.pathname.startsWith("/api/") ? `${url.pathname}${url.search}` : AFTER_SIGN_IN;
  } catch {
    return AFTER_SIGN_IN;
  }
};
