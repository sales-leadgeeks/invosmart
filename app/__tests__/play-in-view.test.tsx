// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlayInView } from "@/components/art/PlayInView";

describe("PlayInView", () => {
  let see: (target: Element) => void;
  const unobserve = vi.fn();
  const canHover = (hover: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("hover") ? hover : true }));

  beforeEach(() => {
    vi.useFakeTimers();
    unobserve.mockClear();
    Object.assign(Element.prototype, { animate: vi.fn() });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: Array<{ isIntersecting: boolean; target: Element }>) => void) {
          see = (target) => callback([{ isIntersecting: true, target }]);
        }
        observe = vi.fn();
        unobserve = unobserve;
        disconnect = vi.fn();
      },
    );
  });
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "animate");
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const mount = () => render(<PlayInView><li className="moves">Reports</li></PlayInView>).getByRole("listitem");

  it("plays a card once when it comes into view on a touch screen", () => {
    canHover(false);
    const card = mount();
    see(card);
    expect(card.dataset.play).toBe("");
    expect(unobserve).toHaveBeenCalledWith(card);
    act(() => vi.advanceTimersByTime(2_000));
    expect(card.dataset.play).toBeUndefined();
  });

  it("leaves it to the pointer where there is one", () => {
    canHover(true);
    see = () => {
      throw new Error("nothing is observed");
    };
    const card = mount();
    expect(() => see(card)).toThrow("nothing is observed");
  });
});
