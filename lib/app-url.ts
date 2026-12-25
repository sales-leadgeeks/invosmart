/** Absolute URL of a path in this deployment, for emails and documents. */
export const appUrl = (path: string, env: Record<string, string | undefined> = process.env): string =>
  new URL(path, env.NEXT_PUBLIC_APP_URL?.trim() || env.NEXTAUTH_URL?.trim() || "http://localhost:3000").toString();
