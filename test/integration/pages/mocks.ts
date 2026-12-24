// Import this first in every page test. What Next provides around a request does
// not exist in a test: the session, the cookies and the headers.
import { vi } from "vitest";

vi.mock("next-auth", () => ({ default: () => undefined, getServerSession: vi.fn() }));

vi.mock("next/headers", () => ({
  cookies: async () => {
    const entries = document.cookie.split("; ").filter(Boolean).map((entry) => [entry.slice(0, entry.indexOf("=")), entry.slice(entry.indexOf("=") + 1)] as const);
    return { get: (name: string) => entries.filter(([key]) => key === name).map(([key, value]) => ({ name: key, value }))[0], getAll: () => entries.map(([name, value]) => ({ name, value })) };
  },
  headers: async () => new Headers({ "accept-language": "en" }),
}));

// React's cache() only exists on the server.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

// jsdom has no layout, so there is nothing to scroll.
Element.prototype.scrollIntoView = () => undefined;
