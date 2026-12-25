// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Leaves } from "@/components/motion/Leaves";
import { Dialog } from "@/components/ui/Dialog";
import { DURATION } from "@/lib/motion/tokens";

const noop = () => undefined;

describe("a dialog that closes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    Object.assign(Element.prototype, { animate: vi.fn() });
  });
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "animate");
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps saying what it said until it is gone, although its owner forgot", () => {
    const Question = ({ about }: { about: string | null }) => (
      <Dialog open={about !== null} onClose={noop} title={about ? `Delete ${about}?` : ""} />
    );
    const { rerender } = render(<Question about="INV-1" />);
    rerender(<Question about={null} />);
    expect(screen.getByText("Delete INV-1?")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(DURATION.press));
    expect(screen.queryByText("Delete INV-1?")).toBeNull();
  });

  it("leaves too when it is taken away instead of closed", () => {
    const Page = ({ asking }: { asking: boolean }) => <Leaves>{asking ? <Dialog open onClose={noop} title="Record payment" /> : null}</Leaves>;
    const { rerender, container } = render(<Page asking />);
    rerender(<Page asking={false} />);
    const dialog = container.querySelector("dialog")!;
    expect(dialog.open).toBe(false);
    expect(dialog.dataset.leaving).toBe("true");
    expect(dialog).toHaveTextContent("Record payment");
    act(() => vi.advanceTimersByTime(DURATION.press));
    expect(container.querySelector("dialog")).toBeNull();
  });
});

describe("a press beside a dialog", () => {
  it("closes it, but not when it began inside, for example to select text", () => {
    const onClose = vi.fn();
    const { container } = render(
      <Dialog open onClose={onClose} title="Record payment">
        <input aria-label="Amount" />
      </Dialog>,
    );
    const dialog = container.querySelector("dialog")!;
    fireEvent.pointerDown(screen.getByLabelText("Amount"));
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
