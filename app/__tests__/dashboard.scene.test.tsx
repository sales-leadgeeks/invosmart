// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Scene } from "@/app/app/dashboard/Scene";
import { nextStep, readScene, SCENE_COOKIE, writeScene, type SetupDone, type SetupStep } from "@/app/app/dashboard/setup";
import * as kit from "@/src/motion/living-ui";

vi.mock("@/src/motion/living-ui", () => ({ countUp: vi.fn(async () => undefined), fill: vi.fn(async () => undefined), glide: vi.fn(async () => undefined), ring: vi.fn(async () => undefined) }));

const page = (done: SetupStep[], lit: SetupStep) => (
  <StrictMode>
    <Scene played={false} done={done}>
      <p data-count="200" data-currency="IDR">
        Rp 200
      </p>
      <span data-fill />
      <ol data-tiles>
        {(["business", "payment", "client"] as const).map((step) => (
          <li key={step} data-tile data-step={step}>
            {step === lit ? <span data-lit data-testid="lit" /> : null}
            <a href={`/${step}`}>{step}</a>
          </li>
        ))}
      </ol>
      <span data-ring>
        <a href="/client">Start</a>
      </span>
    </Scene>
  </StrictMode>
);
const open = async (done: SetupStep[], lit: SetupStep) => {
  const view = render(page(done, lit));
  await act(async () => undefined);
  await act(async () => undefined);
  return view;
};
const tile = (name: string) => screen.getByText(name).closest("li");
const cookie = () => document.cookie.split("; ").find((entry) => entry.startsWith(SCENE_COOKIE))?.split("=")[1];

beforeEach(() => {
  vi.clearAllMocks();
  document.cookie = `${SCENE_COOKIE}=; Path=/; Max-Age=0`;
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  Object.assign(Element.prototype, { animate: vi.fn(() => ({ finished: Promise.resolve() })), getAnimations: () => [] });
  return () => {
    Reflect.deleteProperty(Element.prototype, "animate");
    Reflect.deleteProperty(Element.prototype, "getAnimations");
    vi.unstubAllGlobals();
  };
});

describe("the scene of the dashboard", () => {
  it("counts and fills once per session, after the card has landed", async () => {
    const { unmount, container } = await open([], "business");
    expect(container.firstElementChild).toHaveAttribute("data-play");
    expect(kit.countUp).toHaveBeenLastCalledWith(screen.getByText("Rp 200"), 200, expect.objectContaining({ delay: 420 }));
    expect(kit.fill).toHaveBeenCalled();
    expect(cookie()).toBe("1");

    unmount();
    vi.clearAllMocks();
    // From the memory of the router: the server did not know yet that it has played.
    const again = await open([], "business");
    expect(again.container.firstElementChild).not.toHaveAttribute("data-play");
    for (const step of Object.values(kit)) expect(step).not.toHaveBeenCalled();
  });

  it("moves the light on from the step that was finished, without counting again", async () => {
    document.cookie = `${SCENE_COOKIE}=${writeScene([])}; Path=/`;
    await open(["business"], "payment");
    expect(kit.countUp).not.toHaveBeenCalled();
    const lit = screen.getByTestId("lit");
    expect(kit.glide).toHaveBeenCalledWith(lit, tile("business"), { ms: 0 });
    expect(kit.glide).toHaveBeenLastCalledWith(lit, tile("payment"));
    expect(cookie()).toBe("1.business");
  });

  it("moves nothing when somebody wants less motion: everything is in its place already", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    await open(["business"], "payment");
    for (const step of Object.values(kit)) expect(step).not.toHaveBeenCalled();
    expect(cookie()).toBe("1.business");
  });

  it("lights the tile that has the keyboard focus, and sends out a ring when the button is pressed", async () => {
    await open([], "business");
    vi.clearAllMocks();
    const [link, target] = [screen.getByText("client"), tile("client")];
    vi.spyOn(link, "matches").mockImplementation((selector) => selector === ":focus-visible");
    fireEvent.focus(link);
    expect(kit.glide).toHaveBeenLastCalledWith(screen.getByTestId("lit"), target, { ms: 300 });
    fireEvent.blur(link);
    expect(kit.glide).toHaveBeenLastCalledWith(screen.getByTestId("lit"), tile("business"), { ms: 300 });
    fireEvent.pointerDown(screen.getByText("Start"));
    expect(kit.ring).toHaveBeenCalledExactlyOnceWith(screen.getByText("Start").parentElement);
  });
});

describe("the setup", () => {
  it("continues with the first step that is not done", () => {
    const done: SetupDone = { business: true, payment: false, client: true, invoice: false, sent: false };
    expect(nextStep(done)).toBe("payment");
    expect(nextStep({ business: true, payment: true, client: true, invoice: true, sent: true })).toBeUndefined();
  });

  it("reads back what the cookie remembers, and nothing else", () => {
    expect(readScene(writeScene(["business", "client"]))).toEqual(["business", "client"]);
    expect(readScene(writeScene([]))).toEqual([]);
    expect(readScene(undefined)).toBeNull();
    expect(readScene("<script>")).toBeNull();
    expect(readScene("1.<script>.sent")).toEqual(["sent"]);
  });
});
