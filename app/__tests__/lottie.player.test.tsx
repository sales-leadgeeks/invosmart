// @vitest-environment jsdom
import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Lottie } from "@/components/motion/Lottie";

const { loadAnimation, animation, listeners } = vi.hoisted(() => {
  const listeners: Record<string, () => void> = {};
  const animation = { totalFrames: 46, addEventListener: (name: string, listener: () => void) => (listeners[name] = listener), goToAndStop: vi.fn(), destroy: vi.fn() };
  return { listeners, animation, loadAnimation: vi.fn((_: { autoplay: boolean; loop: boolean; animationData: { nm: string } }) => animation) };
});
vi.mock("lottie-web/build/player/lottie_light", () => ({ default: { loadAnimation } }));

const allowMotion = (allowed: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: allowed }));

describe("Lottie", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const name of Object.keys(listeners)) delete listeners[name];
    Object.assign(Element.prototype, { animate: vi.fn() });
    allowMotion(true);
  });
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "animate");
    vi.unstubAllGlobals();
  });

  it("has its size before anything is loaded, plays once, and is destroyed with the page", async () => {
    const { container, unmount } = render(<Lottie name="paid-stamp" />);
    expect((container.firstChild as HTMLElement).style.aspectRatio).toBe("160 / 176");
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    await waitFor(() => expect(loadAnimation).toHaveBeenCalledTimes(1));
    expect(loadAnimation.mock.calls[0][0]).toMatchObject({ autoplay: true, loop: false, animationData: { nm: "Paid stamp" } });
    unmount();
    expect(animation.destroy).toHaveBeenCalledTimes(1);
  });

  it("shows the last frame, complete and still, for someone who wants less motion", async () => {
    allowMotion(false);
    render(<Lottie name="sleeping-envelope" />);
    await waitFor(() => expect(loadAnimation).toHaveBeenCalledTimes(1));
    expect(loadAnimation.mock.calls[0][0].autoplay).toBe(false);
    expect(animation.goToAndStop).not.toHaveBeenCalled();
    listeners.DOMLoaded();
    expect(animation.goToAndStop).toHaveBeenCalledWith(45, true);
  });

  it("does not start when the page was left while it loaded", async () => {
    const { unmount } = render(<Lottie name="paid-stamp" />);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(loadAnimation).not.toHaveBeenCalled();
  });
});
