// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ColumnChart } from "@/components/charts/ColumnChart";

const groups = [
  { key: "a", label: "Jan", title: "Jan 2026", values: [1_000, 500] },
  { key: "b", label: "Feb", title: "Feb 2026", values: [0, 250] },
];

describe("ColumnChart", () => {
  it("names its series and reads out the exact amounts of a period, with the keyboard too", () => {
    render(<ColumnChart title="Income by month" series={["Income", "Expenses"]} groups={groups} currency="USD" />);
    const chart = screen.getByRole("group", { name: "Income by month" });
    expect(screen.getByText("Expenses")).toBeInTheDocument();

    fireEvent.focus(chart);
    expect(screen.getByText("Feb 2026: Income $0.00, Expenses $2.50")).toBeInTheDocument();
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByText("Jan 2026: Income $10.00, Expenses $5.00")).toBeInTheDocument();
    fireEvent.blur(chart);
    expect(screen.queryByText(/Jan 2026/)).toBeNull();
  });
});
