// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClientCombobox } from "@/components/clients/ClientCombobox";

const clients = ["Acme Studio", "Batik Laras", "Kopi Tiga"].map((name, index) => ({ id: `c${index}`, name, email: null, currency: "IDR" }));

describe("ClientCombobox", () => {
  const scrolledTo: string[] = [];
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { items: clients } })));
    scrolledTo.length = 0;
    Object.assign(Element.prototype, {
      scrollIntoView(this: Element) {
        scrolledTo.push(this.textContent!);
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("brings the client that Enter would pick into view", async () => {
    const onChange = vi.fn();
    render(<ClientCombobox value="" clientId={null} onChange={onChange} />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    await screen.findAllByRole("option");
    // Up from the text goes to the last one, then down again to the first.
    for (const key of ["ArrowUp", "ArrowDown", "ArrowDown"]) fireEvent.keyDown(input, { key });
    expect(scrolledTo).toEqual(["Kopi Tiga", "Acme Studio", "Batik Laras"]);
    expect(input).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Batik Laras" }).id);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("Batik Laras", clients[1]);
  });
});
