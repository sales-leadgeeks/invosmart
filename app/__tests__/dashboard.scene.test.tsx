// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Guide, Scene } from "@/app/app/dashboard/Scene";
import { nextStep, type SetupDone } from "@/app/app/dashboard/setup";
import * as kit from "@/src/motion/living-ui";

vi.mock("@/src/motion/living-ui", () => ({ countUp: vi.fn(async () => undefined), fill: vi.fn(async () => undefined), glide: vi.fn(async () => undefined), press: vi.fn(async () => undefined) }));

const page = (next: string, done: string[] = []) => (
  <StrictMode>
    <Scene next={next} done={done}>
      <span data-seat />
      <p data-count="200" data-currency="IDR">
        Rp 200
      </p>
      <span data-fill />
      <ol>
        <li data-step="client" />
      </ol>
      <div data-next={next}>
        <Guide />
        <a href="/somewhere" data-press>
          Start
        </a>
      </div>
    </Scene>
  </StrictMode>
);
const open = async (next: string, done?: string[]) => {
  const view = render(page(next, done));
  await act(async () => undefined);
  return view;
};
const lastStart = () => vi.mocked(kit.glide).mock.calls.filter(([, , options]) => options?.ms === 0).at(-1)?.[1];

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  Object.assign(Element.prototype, { animate: vi.fn(() => ({ finished: Promise.resolve() })) });
  return () => {
    Reflect.deleteProperty(Element.prototype, "animate");
    vi.unstubAllGlobals();
  };
});

describe("the scene of the dashboard", () => {
  it("counts, fills, flies to the one thing to do next and presses it, once per session", async () => {
    const { unmount } = await open("invoice:1");
    expect(kit.countUp).toHaveBeenLastCalledWith(screen.getByText("Rp 200"), 200, expect.objectContaining({ ms: 800 }));
    expect(kit.fill).toHaveBeenCalled();
    expect(lastStart()).toHaveAttribute("data-seat");
    // Effects run twice in development; the button is pressed once.
    expect(kit.press).toHaveBeenCalledExactlyOnceWith(screen.getByRole("link", { name: "Start" }));

    unmount();
    vi.clearAllMocks();
    await open("invoice:1");
    for (const step of Object.values(kit)) expect(step).not.toHaveBeenCalled();
  });

  it("flies on from the step that was finished, without counting again", async () => {
    const { unmount } = await open("setup:client");
    unmount();
    vi.clearAllMocks();
    await open("setup:invoice", ["client"]);
    expect(kit.countUp).not.toHaveBeenCalled();
    expect(lastStart()).toHaveAttribute("data-step", "client");
    expect(kit.press).toHaveBeenCalledOnce();
  });

  it("does nothing when somebody wants less motion: everything is in its place already", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    await open("setup:client");
    for (const step of Object.values(kit)) expect(step).not.toHaveBeenCalled();
    expect(screen.getByText("Rp 200")).toBeInTheDocument();
  });

  it("works without storage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    await open("new");
    expect(kit.press).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});

it("the next setup step is the first that is not done", () => {
  const done: SetupDone = { business: true, payment: false, client: true, invoice: false, sent: false };
  expect(nextStep(done)).toBe("payment");
  expect(nextStep({ business: true, payment: true, client: true, invoice: true, sent: true })).toBeUndefined();
});
