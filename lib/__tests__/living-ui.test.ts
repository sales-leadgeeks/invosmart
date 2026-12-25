// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { countUp, fill, glide, press } from "@/src/motion/living-ui";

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
  await Promise.all([countUp(text, 7), fill(bar, 0.4), glide(guide, target), press(button)]);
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
  it("flies an SVG along a curve and parks its middle beside the middle of the target", async () => {
    const guide = boxed(document.createElementNS("http://www.w3.org/2000/svg", "svg"), 0, 0, 40, 40);
    const target = boxed(document.createElement("button"), 300, 0, 100, 40);
    const over = glide(guide, target, { dx: -80 });
    expect(guide.style.transform).toBe("translate(250px, 0px)");
    // Halfway along, and above the straight line.
    expect((runs[0].frames as Array<{ transform: string }>)[6].transform).toMatch(/^translate\(125px, -\d/);
    expect(runs[0].options.duration).toBe(600);
    runs[0].finish();
    await over;
  });

  it("needs no transform at home, and no flight when it is there", async () => {
    const guide = boxed(document.createElement("span"), 10, 10, 40, 40);
    const home = boxed(document.createElement("span"), 10, 10, 40, 40);
    guide.style.transform = "translate(50px, 50px)";
    await glide(guide, home);
    expect(guide.style.transform).toBe("");
    expect(runs).toEqual([]);
  });
});

it("press dips the button, sends out one ring, does not click and leaves nothing behind", async () => {
  const button = boxed(document.createElement("button"), 0, 0, 100, 40);
  const clicked = vi.fn();
  button.addEventListener("click", clicked);
  const over = press(button);
  expect(runs.map(({ options }) => options.pseudoElement)).toEqual([undefined, "::after"]);
  expect(button.classList.contains("living-ring")).toBe(true);
  runs.forEach(({ finish }) => finish());
  await over;
  expect(button.classList.contains("living-ring")).toBe(false);
  expect(clicked).not.toHaveBeenCalled();
});
