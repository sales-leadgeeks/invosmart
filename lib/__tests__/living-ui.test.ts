// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { countUp, fill, glide, ring } from "@/src/motion/living-ui";

type Run = { finish: () => void; cancel: () => void; options: KeyframeAnimationOptions; frames: unknown; playState: string };
let runs: Run[] = [];
let progress = 0;
let frame: FrameRequestCallback = () => undefined;

/** jsdom has no animations and no layout, so both are given to it here. */
const allowMotion = (allowed: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: allowed }));
const animate = (frames: unknown, options: KeyframeAnimationOptions) => {
  let resolve = () => undefined as void;
  let reject = () => undefined as void;
  const finished = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const run = {
    frames,
    options,
    playState: "running",
    finished,
    effect: { getComputedTiming: () => ({ progress }) },
    finish: () => {
      run.playState = "finished";
      resolve();
    },
    cancel: () => {
      run.playState = "idle";
      reject();
    },
  };
  runs.push(run);
  return run;
};
const boxed = <T extends Element>(element: T, left: number, top: number, width: number, height: number) =>
  Object.assign(element, { getBoundingClientRect: () => ({ left, top, width, height }) as DOMRect });

beforeEach(() => {
  runs = [];
  progress = 0;
  Object.assign(Element.prototype, { animate });
  allowMotion(true);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("DOMMatrixReadOnly", class { e = 0; f = 0; });
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "animate");
  vi.unstubAllGlobals();
});

describe("countUp", () => {
  const figure = () => boxed(Object.assign(document.createElement("p"), { textContent: "Rp 200" }), 0, 0, 90, 20);
  const format = (value: number) => `Rp ${value}`;

  it("counts at the pace of its clock and keeps the width of the last figure meanwhile", async () => {
    const element = figure();
    const over = countUp(element, 200, { format });
    expect(element.textContent).toBe("Rp 0");
    expect(element.style.minWidth).toBe("90px");
    progress = 0.5;
    frame(0);
    expect(element.textContent).toBe("Rp 100");
    runs[0].finish();
    await over;
    expect(element.textContent).toBe("Rp 200");
    expect(element.style.minWidth).toBe("");
  });

  it("shows 0 while it waits for its turn", () => {
    const element = figure();
    void countUp(element, 200, { format, delay: 400 });
    expect(element.textContent).toBe("Rp 0");
    expect(runs[0].options.delay).toBe(400);
  });

  it("can be called twice: the second run goes on, and only it writes the last figure", async () => {
    const element = figure();
    const first = countUp(element, 200, { format });
    const second = countUp(element, 200, { format });
    await first;
    expect(runs[0].playState).toBe("idle");
    expect(element.textContent).toBe("Rp 0");
    runs[1].finish();
    await second;
    expect(element.textContent).toBe("Rp 200");
  });
});

it("with less motion everything is in its last state at once", async () => {
  allowMotion(false);
  const [text, bar, guide, target, button] = ["p", "span", "span", "span", "button"].map((name) => document.createElement(name));
  boxed(guide, 0, 0, 40, 40);
  boxed(target, 100, 200, 40, 40);
  await Promise.all([countUp(text, 7), fill(bar, 0.4), glide(guide, target), ring(button)]);
  expect(runs).toEqual([]);
  expect(text.textContent).toBe("7");
  expect(bar.style.transform).toBe("scaleX(0.4)");
  expect(guide.style.transform).toBe("translate(100px, 200px)");
  expect(button.className).toBe("");
});

it("fill only scales the bar", async () => {
  const bar = document.createElement("span");
  const over = fill(bar, 1);
  expect(runs[0]).toMatchObject({ frames: { transform: ["scaleX(0)", "scaleX(1)"] }, options: { duration: 800 } });
  runs[0].finish();
  await over;
});

describe("glide", () => {
  it("moves an SVG until its middle is on the middle of the target, and leaves it there", async () => {
    const guide = boxed(document.createElementNS("http://www.w3.org/2000/svg", "svg"), 0, 0, 40, 40);
    const target = boxed(document.createElement("button"), 300, 50, 100, 40);
    const over = glide(guide, target, { ms: 300 });
    expect(guide.style.transform).toBe("translate(330px, 50px)");
    expect(runs[0]).toMatchObject({ frames: { transform: ["translate(0px, 0px)", "translate(330px, 50px)"] }, options: { duration: 300 } });
    runs[0].finish();
    await over;
  });

  it("needs no transform at home, and does not move when it is there", async () => {
    const guide = boxed(document.createElement("span"), 10, 10, 40, 40);
    const home = boxed(document.createElement("span"), 10, 10, 40, 40);
    guide.style.transform = "translate(50px, 50px)";
    await glide(guide, home);
    expect(guide.style.transform).toBe("");
    expect(runs).toEqual([]);
  });
});

it("ring sends out one wave that is not an element, and leaves nothing behind", async () => {
  const button = boxed(document.createElement("span"), 0, 0, 100, 40);
  const over = ring(button);
  expect(runs.map(({ options }) => options.pseudoElement)).toEqual(["::after"]);
  expect(button.classList.contains("living-ring")).toBe(true);
  runs[0].finish();
  await over;
  expect(button.classList.contains("living-ring")).toBe(false);
  expect(button.childElementCount).toBe(0);
});
