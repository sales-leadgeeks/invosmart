const rawVersion = process.env.NEXT_PUBLIC_APP_VERSION ?? "v1.0.0";

const normalizedVersion = rawVersion.startsWith("v") ? rawVersion : `v${rawVersion}`;

export const APP_VERSION = normalizedVersion;

export const RELEASE_TAG = `invo-smart@${APP_VERSION}`;
