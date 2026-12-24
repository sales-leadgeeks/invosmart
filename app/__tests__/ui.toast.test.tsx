// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ToastProvider, useToast } from "@/context/ToastContext";

const TriggerToast = ({ variant }: { variant?: "success" | "error" }) => {
  const { notify } = useToast();
  return (
    <button
      type="button"
      onClick={() => notify({ title: "Toast title", description: "Toast description", variant })}
    >
      Trigger
    </button>
  );
};

describe("ToastProvider", () => {
  it("menampilkan dan menutup toast", async () => {
    render(
      <ToastProvider>
        <TriggerToast />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByText(/trigger/i));

    expect(await screen.findByText(/toast title/i)).toBeInTheDocument();
    expect(await screen.findByText(/toast description/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));

    expect(screen.queryByText(/toast title/i)).not.toBeInTheDocument();
  });

  it.each([
    ["success", 0],
    ["error", 1],
  ] as const)("after a while a %s message is on screen %i times", (variant, shown) => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <TriggerToast variant={variant} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText(/trigger/i));
    expect(screen.getAllByText("Toast title")).toHaveLength(1);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryAllByText("Toast title")).toHaveLength(shown);
    vi.useRealTimers();
  });
});
