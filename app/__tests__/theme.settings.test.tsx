// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeSettingsPanel } from "@/app/app/settings/theme/ThemeSettingsPanel";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/context/ToastContext";

vi.mock("next-auth/react", async () => vi.importActual("../../test/mocks/next-auth-react"));

const root = document.documentElement;
const brand = () => root.style.getPropertyValue("--color-primary");

describe("theme settings", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <ThemeProvider>
        <ToastProvider>
          <ThemeSettingsPanel aiAvailable />
        </ToastProvider>
      </ThemeProvider>,
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows a mode, a preset and a typed color at once", () => {
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(root.dataset.theme).toBe("light");

    fireEvent.click(screen.getByRole("button", { name: "Ocean" }));
    expect(brand()).toBe("14 165 233");
    expect(screen.getByRole("button", { name: "Ocean" })).toHaveAttribute("aria-pressed", "true");

    const code = screen.getByRole("textbox", { name: "Color code" });
    fireEvent.change(code, { target: { value: "#1122" } });
    expect(code).toBeInvalid();
    expect(brand()).toBe("14 165 233");
    fireEvent.change(code, { target: { value: "#112233" } });
    expect(code).not.toBeInvalid();
    expect(brand()).toBe("17 34 51");
  });

  it("says so when saving fails, and confirms when it works", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "x", code: "UNAUTHORIZED" }, { status: 401 }));
    fireEvent.click(screen.getByRole("button", { name: "Save theme" }));
    expect(await screen.findByText("Your session has ended. Sign in again.")).toBeInTheDocument();
    expect(screen.queryByText("Theme saved")).toBeNull();

    fetchMock.mockResolvedValueOnce(Response.json({ data: {} }));
    fireEvent.click(screen.getByRole("button", { name: "Save theme" }));
    expect(await screen.findByText("Theme saved")).toBeInTheDocument();
  });

  it("tries out the color the AI suggests", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { primary: "#0f766e", label: "Calm teal", description: "Quiet and clear." } }));
    fireEvent.click(screen.getByRole("button", { name: "Suggest a color with AI" }));
    expect(await screen.findByText("Calm teal")).toBeInTheDocument();
    await waitFor(() => expect(brand()).toBe("15 118 110"));
  });
});
