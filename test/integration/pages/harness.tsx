/// <reference types="vite/client" />
// Renders real pages against the real database, in jsdom. A page runs as on the
// server: session, permissions and queries included. What it renders can then be
// used: requests from the browser go to the route handlers in this process.
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { cloneElement, isValidElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { expect, vi } from "vitest";

type Loader = () => Promise<Record<string, unknown>>;
type Params = Record<string, string>;

const pages = import.meta.glob("/app/**/page.tsx") as Record<string, Loader>;
const layouts = import.meta.glob(["/app/app/layout.tsx", "/app/app/admin/layout.tsx"]) as Record<string, Loader>;
/** The pages of the platform administrator, which have a layout of their own inside the one of the app. */
const OPERATOR = /^\/(app\/admin|devtools)(\/|$)/;
const routes = import.meta.glob("/app/api/**/route.ts") as Record<string, Loader>;

/** Finds the file that serves a path. Fixed segments win over parameters, as in Next. */
const match = (files: Record<string, Loader>, path: string): { load: Loader; params: Params } => {
  const found = Object.entries(files)
    .map(([file, load]) => {
      const pattern = file.replace(/^\/app/, "").replace(/\/(page\.tsx|route\.ts)$/, "").replace(/\/\([^)]+\)/g, "") || "/";
      const names = [...pattern.matchAll(/\[(?:\.\.\.)?([^\]]+)\]/g)].map(([, name]) => name);
      const hit = new RegExp(`^${pattern.replace(/\[\.\.\.[^\]]+\]/g, "(.+)").replace(/\[[^\]]+\]/g, "([^/]+)")}$`).exec(path);
      return hit ? { load, params: Object.fromEntries(names.map((name, index) => [name, decodeURIComponent(hit[index + 1])])) } : null;
    })
    .filter((candidate) => candidate !== null)
    .sort((a, b) => Object.keys(a.params).length - Object.keys(b.params).length);
  if (!found[0]) throw new Error(`Nothing serves ${path}`);
  return found[0];
};

/** React 18 cannot render async components, so they are awaited first, as the server would. */
const settle = async (node: ReactNode | Promise<ReactNode>): Promise<ReactNode> => {
  const value = await node;
  if (Array.isArray(value)) return Promise.all(value.map(settle));
  if (!isValidElement(value)) return value;
  const { type, props } = value as ReactElement<{ children?: ReactNode }>;
  if (typeof type === "function" && type.constructor.name === "AsyncFunction") {
    return settle((type as (props: unknown) => Promise<ReactNode>)(props));
  }
  const changed: Record<string, ReactNode> = {};
  for (const [name, prop] of Object.entries(props)) {
    if (isValidElement(prop) || Array.isArray(prop)) changed[name] = (await settle(prop)) as ReactNode;
  }
  if (Object.keys(changed).length === 0) return value;
  // Children that were written one by one stay that way; only real lists need keys.
  const { children, ...others } = changed;
  return Array.isArray(children) ? cloneElement(value, others, ...children) : cloneElement(value, changed);
};

export const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };

export const origin = "http://localhost:3000";

/** Serves the browser's requests from the route handlers, and lists them. */
export const serveRequests = () => {
  const requests: Array<{ method: string; path: string; status: number }> = [];
  const network = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), origin);
    // The server's own calls, which end at the provider stub.
    if (url.origin !== origin) return network(input, init);
    const request = new NextRequest(new Request(input instanceof Request ? input : url, init));
    const { pathname } = request.nextUrl;
    if (pathname === "/api/auth/session") return Response.json((await getServerSession()) ?? {});
    const { load, params } = match(routes, pathname);
    const handler = (await load())[request.method] as undefined | ((request: NextRequest, context: unknown) => Promise<Response>);
    if (!handler) throw new Error(`${request.method} ${pathname} does not exist`);
    const response = await handler(request, { params: Promise.resolve(params) });
    requests.push({ method: request.method, path: pathname, status: response.status });
    return response;
  });
  return requests;
};

export type PageOptions = { locale?: "en" | "id"; layout?: boolean };

/** Opens `path` in a page for whoever `signInAs` signed in. Redirects and 404s throw, as in Next. */
export const openPage = async (path: string, { locale = "en", layout = path.startsWith("/app") || OPERATOR.test(path) }: PageOptions = {}) => {
  const url = new URL(path, origin);
  const { load, params } = match(pages, url.pathname);
  const Page = (await load()).default as ComponentType<object>;
  const searchParams = Object.fromEntries([...new Set(url.searchParams.keys())].map((name) => [name, url.searchParams.getAll(name).length > 1 ? url.searchParams.getAll(name) : url.searchParams.get(name)]));
  document.cookie = `invosmart.locale=${locale}; path=/`;
  window.history.replaceState(null, "", path);

  const props = { params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) };
  let content = await settle(<Page {...props} />);
  if (layout) {
    for (const file of [...(OPERATOR.test(url.pathname) ? ["/app/app/admin/layout.tsx"] : []), "/app/app/layout.tsx"]) {
      const Layout = (await layouts[file]()).default as (props: { children: ReactNode }) => Promise<ReactNode>;
      content = await settle(Layout({ children: content }));
    }
  }
  const { default: ClientProviders } = await import("@/components/ClientProviders");
  return render(
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={url.pathname}>
        <SearchParamsContext.Provider value={url.searchParams}>
          <ClientProviders locale={locale}>{content}</ClientProviders>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
};

/** Translation keys and unfilled placeholders that reached the reader. */
export const expectTranslated = (container: HTMLElement, path: string) => {
  // Paths of the customer API, such as /invoices/{id}, are meant to look like this.
  const text = (container.textContent ?? "").replaceAll(/\/\{[A-Za-z]+\}/g, "/");
  expect(text, path).not.toMatch(/\b(?:nav|common|invoices|quotes|clients|expenses|reports|settings|dashboard|auth|errors|payments|team|webhooks|assistant|operator)\.[a-z]+[A-Za-z.]*\b/);
  expect(text, path).not.toMatch(/\{[a-z][A-Za-z]*\}|undefined|NaN|\[object Object\]|Invalid Date/);
};

const byName = (name: string) => ({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });

// Behind a click are a real database, PDFs and a mail server, which take longer than
// the default of one second on a machine that is busy with other tests.
configure({ asyncUtilTimeout: 10_000 });

/** What a person does on the open page. Every action waits until the page allows it. */
export const person = {
  /** Presses a button, menu entry or link with this name, in the open dialog when there is one. */
  press: async (name: string) => {
    const find = () => {
      const dialogs = document.querySelectorAll<HTMLElement>("dialog[open]");
      const scope = within(dialogs[dialogs.length - 1] ?? document.body);
      const button = scope.queryAllByRole("button", byName(name)).at(-1);
      if (!button) throw new Error(`There is no button "${name}"`);
      if ((button as HTMLButtonElement).disabled) throw new Error(`"${name}" is disabled`);
      return button;
    };
    fireEvent.click(await waitFor(find));
  },
  fill: (label: string, value: string) => {
    const dialogs = document.querySelectorAll<HTMLElement>("dialog[open]");
    const scope = within(dialogs[dialogs.length - 1] ?? document.body);
    fireEvent.change(scope.getAllByLabelText(byName(label).name).at(-1)!, { target: { value } });
  },
  tick: (label: string) => fireEvent.click(screen.getAllByRole("checkbox", { name: label }).at(-1)!),
  sees: async (text: string | RegExp) => expect((await screen.findAllByText(text)).length).toBeGreaterThan(0),
};
