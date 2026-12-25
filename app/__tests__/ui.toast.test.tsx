// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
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

  it("says a problem inside the dialog that caused it, where it can be reached", async () => {
    const Asking = ({ givesUp = false }: { givesUp?: boolean }) => {
      const { notify } = useToast();
      const [open, setOpen] = useState(true);
      const fail = () => {
        notify({ title: "It did not work", variant: "error" });
        if (givesUp) setOpen(false);
      };
      return <ConfirmActionDialog open={open} title="Sure?" description="Really?" confirmLabel="Yes" onConfirm={fail} onClose={() => setOpen(false)} />;
    };
    const { unmount } = render(<ToastProvider><Asking /></ToastProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(within(screen.getByRole("alertdialog")).getByRole("alert")).toHaveTextContent("It did not work");
    unmount();

    // When the dialog closes at the same moment, the message is on the page.
    render(<ToastProvider><Asking givesUp /></ToastProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("It did not work");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("does not go away while somebody is reading it", () => {
    vi.useFakeTimers();
    render(<ToastProvider><TriggerToast variant="success" /></ToastProvider>);
    fireEvent.click(screen.getByText(/trigger/i));
    fireEvent.pointerEnter(screen.getByRole("status"));
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText("Toast title")).toBeInTheDocument();
    fireEvent.pointerLeave(screen.getByRole("status"));
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByText("Toast title")).toBeNull();
    vi.useRealTimers();
  });

  it("goes on where it stopped after somebody has looked at it, and stays when it is clicked", () => {
    vi.useFakeTimers();
    render(<ToastProvider><TriggerToast variant="success" /></ToastProvider>);
    fireEvent.click(screen.getByText(/trigger/i));
    const toast = screen.getByRole("status");
    act(() => vi.advanceTimersByTime(5_000));
    fireEvent.pointerEnter(toast);
    act(() => vi.advanceTimersByTime(30_000));
    fireEvent.pointerLeave(toast);
    // One of the six seconds is left.
    act(() => vi.advanceTimersByTime(900));
    expect(screen.getByText("Toast title")).toBeInTheDocument();
    expect(toast.querySelector(".toast-time")).not.toBeNull();

    fireEvent.click(screen.getByText("Toast title"));
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText("Toast title")).toBeInTheDocument();
    expect(toast.querySelector(".toast-time")).toBeNull();
    expect(screen.getByText("Toast description")).toBeVisible();
    vi.useRealTimers();
  });

  it("announces the same problem again when it happens again", () => {
    const Failing = () => {
      const { notify } = useToast();
      return <ConfirmActionDialog open title="Sure?" description="Really?" confirmLabel="Yes" onConfirm={() => notify({ title: "It did not work", variant: "error" })} onClose={() => undefined} />;
    };
    render(<ToastProvider><Failing /></ToastProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    const first = screen.getByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(screen.getByRole("alert")).not.toBe(first);
  });
});
