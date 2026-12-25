// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AppShell } from "@/components/layout/AppShell";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/invoices", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/layout/WorkspaceContext", () => ({ useWorkspace: () => ({ can: () => true, workspace: { id: "1", name: "Studio" }, workspaces: [], user: { name: "Rani", email: "" }, isPlatformAdmin: false }) }));
vi.mock("@/context/ToastContext", () => ({ useToast: () => ({ notify: vi.fn() }) }));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));

let wide = false;
const listeners = new Set<() => void>();
const dialog = () => document.querySelector("dialog");

beforeEach(() => {
  wide = false;
  listeners.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("min-width: 1024px") && wide;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const open = () => fireEvent.click(screen.getByRole("button", { name: "Menu" }));

it("closes the menu of a phone when the window becomes wide", () => {
  render(<AppShell>page</AppShell>);
  open();
  expect(dialog()).toBeInTheDocument();
  wide = true;
  act(() => listeners.forEach((listener) => listener()));
  expect(dialog()).toBeNull();
});

it("closes it too when the window became wide just before anybody listened", () => {
  render(<AppShell>page</AppShell>);
  // No event will come: at the moment of listening it is wide already.
  wide = true;
  open();
  expect(dialog()).toBeNull();
});
