// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PWARegister } from "@/components/PWARegister";

class FakeWorker extends EventTarget {
  state = "installing";
  postMessage = vi.fn();
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

const registration = Object.assign(new EventTarget(), {
  installing: null as FakeWorker | null,
  waiting: null as FakeWorker | null,
  update: vi.fn(async () => undefined),
});
const container = Object.assign(new EventTarget(), {
  controller: null as object | null,
  register: vi.fn(async () => registration),
});
const reload = vi.fn();

const renderAndSettle = () => act(async () => void render(<PWARegister />));

const download = async () => {
  const worker = new FakeWorker();
  registration.installing = worker;
  await act(async () => {
    registration.dispatchEvent(new Event("updatefound"));
    worker.become("installed");
  });
  return worker;
};

describe("PWA updates", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: container });
    vi.stubGlobal("location", { ...window.location, reload });
    container.controller = {};
    registration.waiting = null;
    reload.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("asks before it reloads, and only then activates the new version", async () => {
    await renderAndSettle();
    const worker = await download();

    expect(screen.getByRole("status")).toHaveTextContent("A new version of InvoSmart is ready.");
    expect(worker.postMessage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(worker.postMessage).toHaveBeenCalledWith("activate");
    expect(reload).not.toHaveBeenCalled();

    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("offers a version that was downloaded before this page opened", async () => {
    registration.waiting = Object.assign(new FakeWorker(), { state: "installed" });
    await renderAndSettle();
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it("just reloads when another tab already activated the new version", async () => {
    await renderAndSettle();
    const worker = await download();
    worker.state = "activated";
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("stays silent on the first installation", async () => {
    container.controller = null;
    await renderAndSettle();
    await download();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("looks for a new version when the app comes back to the front", async () => {
    await renderAndSettle();
    registration.update.mockClear();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(registration.update).toHaveBeenCalledOnce();
  });
});
