// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NavigationProgress } from "@/components/layout/NavigationProgress";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/app/invoices"), useSearchParams: () => new URLSearchParams() }));

/** `followed` is what next/link does: it stops the browser and navigates itself. */
const Page = ({ href, followed = true }: { href: string; followed?: boolean }) => (
  <>
    <NavigationProgress />
    <a href={href} onClick={(event) => followed && event.preventDefault()}>
      <span>Go</span>
    </a>
  </>
);

const loading = () => screen.queryByText("Loading...") !== null;
const click = () => fireEvent.click(screen.getByText("Go"));

describe("NavigationProgress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/app/invoices");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(usePathname).mockReturnValue("/app/invoices");
  });

  it("shows from the click on a link until the next page is there", () => {
    const { rerender } = render(<Page href="/app/clients" />);
    expect(loading()).toBe(false);
    click();
    expect(loading()).toBe(true);
    vi.mocked(usePathname).mockReturnValue("/app/clients");
    rerender(<Page href="/app/clients" />);
    expect(loading()).toBe(false);
  });

  it("gives up on a page that never comes", () => {
    render(<Page href="/app" />);
    click();
    act(() => vi.advanceTimersByTime(20_000));
    expect(loading()).toBe(false);
  });

  it.each([
    ["the page that is open", { href: "/app/invoices#main" }],
    ["a file or a new tab", { href: "/api/invoices/export", followed: false }],
  ])("stays away for a link to %s", (_, props) => {
    render(<Page {...props} />);
    // jsdom cannot navigate and would only complain.
    if (props.followed === false) screen.getByText("Go").parentElement!.setAttribute("target", "_blank");
    click();
    expect(loading()).toBe(false);
  });
});
