// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NotaSet } from "@/components/site/NotaSet";

describe("the example on the landing page", () => {
  it("calculates what the visitor writes, and leaves the same figures on the copy", () => {
    render(<NotaSet />);
    fireEvent.change(screen.getByRole("textbox", { name: "Quantity: Menu design" }), { target: { value: "2x" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Price: Menu design" }), { target: { value: "1.000.000" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Quantity: Product photos" }), { target: { value: "" } });
    // 2 x 1,000,000 and 11% PPN, on the original and on the copy below it.
    expect(screen.getAllByText("Rp 2.220.000")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Send it to the client" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getAllByText("Rp 2.220.000")).toHaveLength(1);
    // The button that was pressed left with the sheet; the keyboard is not left behind.
    const again = screen.getByRole("button", { name: "Put the original back" });
    expect(again).toHaveFocus();

    fireEvent.click(again);
    expect(screen.getByRole("textbox", { name: "Quantity: Menu design" })).toHaveValue("2");
    expect(screen.getByRole("button", { name: "Send it to the client" })).toHaveFocus();
  });
});
