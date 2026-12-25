// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HeldPaper } from "@/components/motion/HeldPaper";
import { MovingRows } from "@/components/motion/MovingRows";
import { Travel } from "@/components/motion/Travel";
import { photograph, SHEET_ID, showCopy, tearOff } from "@/lib/motion/tear";
import { DURATION, EASING } from "@/lib/motion/tokens";
import { usePresence } from "@/lib/motion/usePresence";

const animate = vi.fn();
let finish: () => void = () => undefined;

/** jsdom has no animations and no layout, so both are given to it here. */
const allowMotion = (allowed: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: allowed }));
const box = (left: number, top: number, width = 100, height = 20) => ({ left, top, width, height }) as DOMRect;
const torn = () => document.querySelector(".torn-sheet");

beforeEach(() => {
  animate.mockReset().mockImplementation(() => ({ finished: new Promise<void>((resolve) => (finish = resolve)) }));
  Object.assign(Element.prototype, { animate, getAnimations: () => [] });
  allowMotion(true);
});
afterEach(() => {
  window.dispatchEvent(new Event("pointerdown"));
  document.body.innerHTML = "";
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(Element.prototype, "getAnimations");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("tearOff", () => {
  const sheet = () => {
    document.body.innerHTML = `<div id="${SHEET_ID}"><span data-paper="original"></span><input id="a" name="a"><dialog open>Sure?</dialog><p>INV-1</p></div>`;
    document.querySelector("input")!.value = "typed";
    return document.getElementById(SHEET_ID)!;
  };

  it("covers the page with a picture nobody can reach, and lets it go when the copy is there", async () => {
    sheet();
    tearOff();
    const picture = torn() as HTMLElement;
    expect(picture).toHaveTextContent("INV-1");
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(picture.inert).toBe(true);
    expect(picture.querySelector("input")).toHaveValue("typed");
    // The page underneath keeps its ids, its paper and its dialog to itself.
    expect(picture.querySelector("[id], [name], [data-paper], dialog")).toBeNull();
    expect(animate).not.toHaveBeenCalled();

    showCopy();
    expect(animate).toHaveBeenCalledWith(expect.any(Array), { duration: DURATION.signature, fill: "forwards" });
    finish();
    await act(async () => undefined);
    expect(torn()).toBeNull();
  });

  it.each(["pointerdown", "keydown", "wheel"])("is gone at once on %s", (type) => {
    sheet();
    tearOff();
    window.dispatchEvent(new Event(type));
    expect(torn()).toBeNull();
    showCopy();
    expect(animate).not.toHaveBeenCalled();
  });

  it("does not stay when the page underneath never comes", () => {
    vi.useFakeTimers();
    sheet();
    tearOff();
    vi.advanceTimersByTime(10_000);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("shows a form as it was written, when its picture was taken before it was sent", () => {
    const form = sheet();
    const picture = photograph();
    form.querySelector("p")!.textContent = "Saving";
    tearOff(picture);
    expect(torn()).toHaveTextContent("INV-1");
  });

  it("does nothing for someone who wants less motion", () => {
    allowMotion(false);
    sheet();
    tearOff();
    expect(torn()).toBeNull();
  });

  it("is let go by the page that turned from an original into a copy", () => {
    const { rerender } = render(<HeldPaper paper="original" />);
    sheet();
    tearOff();
    expect(animate).not.toHaveBeenCalled();
    rerender(<HeldPaper paper="copy" />);
    expect(animate).toHaveBeenCalledTimes(1);
  });
});

describe("Travel", () => {
  it("comes from where the same thing was on the page before, and only then", async () => {
    const place = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(box(10, 300));
    const { rerender } = render(<Travel key="list" name="invoice:1" />);
    expect(animate).not.toHaveBeenCalled();

    place.mockReturnValueOnce(box(10, 300)).mockReturnValue(box(50, 40, 200, 40));
    rerender(<Travel key="page" name="invoice:1" />);
    // Not before the new page has been scrolled to its top.
    expect(animate).not.toHaveBeenCalled();
    await act(async () => undefined);
    expect(animate).toHaveBeenCalledTimes(1);
    const [[from], timing] = animate.mock.calls[0];
    expect(from.transform).toBe("translate(-40px, 260px) scale(0.5, 0.5)");
    expect(timing.duration).toBe(DURATION.layout);

    rerender(<Travel key="other" name="invoice:2" />);
    await act(async () => undefined);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("does not travel back into a list, where a table would cut it off", async () => {
    const place = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(box(50, 40));
    const { rerender } = render(<Travel key="page" name="invoice:3" />);
    place.mockReturnValueOnce(box(50, 40)).mockReturnValue(box(10, 300));
    rerender(<Travel key="list" name="invoice:3" oneWay />);
    await act(async () => undefined);
    expect(animate).not.toHaveBeenCalled();
  });
});

describe("MovingRows", () => {
  const Rows = ({ order }: { order: string[] }) => (
    <table>
      <MovingRows>
        {order.map((name) => (
          <tr key={name} data-row={name}>
            <td>{name}</td>
          </tr>
        ))}
      </MovingRows>
    </table>
  );

  let height = 40;
  beforeEach(() => {
    height = 40;
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.tagName === "TR" ? [...this.parentElement!.children].indexOf(this) * height : 0;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return box(0, (this as HTMLElement).offsetTop);
    });
  });

  it("moves the rows that changed places, and nothing else", () => {
    const { rerender } = render(<Rows order={["a", "b", "c"]} />);
    expect(animate).not.toHaveBeenCalled();
    rerender(<Rows order={["c", "b", "a", "d"]} />);
    expect(animate.mock.calls.map(([[from]]) => from.transform)).toEqual(["translateY(80px)", "translateY(-80px)"]);
    expect(screen.getAllByRole("row").map((row) => row.textContent)).toEqual(["c", "b", "a", "d"]);
  });

  it("leaves a list alone that is mostly new, or only laid out again", () => {
    const { rerender } = render(<Rows order={["a", "b", "c"]} />);
    height = 60;
    rerender(<Rows order={["a", "b", "c"]} />);
    rerender(<Rows order={["x", "y", "a"]} />);
    expect(animate).not.toHaveBeenCalled();
  });

  it("does not let a tall row hide the others on its way", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.row === "a" ? 90 : 40;
    });
    const { rerender } = render(<Rows order={["a", "b", "c"]} />);
    rerender(<Rows order={["b", "c", "a"]} />);
    expect(animate).not.toHaveBeenCalled();
  });

  it("asks for a spring only where the browser has one; elsewhere the animation would throw", () => {
    const { rerender } = render(<Rows order={["a", "b"]} />);
    rerender(<Rows order={["b", "a"]} />);
    expect(animate.mock.calls[0][1].easing).toBe(EASING.settle);
    vi.stubGlobal("CSS", { supports: () => true });
    rerender(<Rows order={["a", "b"]} />);
    expect(animate.mock.calls.at(-1)![1].easing).toBe(EASING.spring);
  });
});

describe("usePresence", () => {
  const Slip = ({ open }: { open: boolean }) => {
    const { present, leaving } = usePresence(open);
    return present ? <p data-leaving={leaving}>slip</p> : null;
  };

  it("keeps what was closed until it has left, unless it opens again", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Slip open />);
    rerender(<Slip open={false} />);
    expect(screen.getByText("slip").dataset.leaving).toBe("true");
    rerender(<Slip open />);
    act(() => vi.advanceTimersByTime(DURATION.leave * 2));
    expect(screen.getByText("slip").dataset.leaving).toBe("false");
    rerender(<Slip open={false} />);
    act(() => vi.advanceTimersByTime(DURATION.leave));
    expect(screen.queryByText("slip")).toBeNull();
  });

  it("closes at once for someone who wants less motion", () => {
    allowMotion(false);
    const { rerender } = render(<Slip open />);
    rerender(<Slip open={false} />);
    expect(screen.queryByText("slip")).toBeNull();
  });
});
