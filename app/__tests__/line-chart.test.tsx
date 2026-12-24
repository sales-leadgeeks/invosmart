// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LineChart } from "@/components/charts/LineChart";

const points = [
  { at: "2026-12-01T00:00:00Z", values: [1_200, 2_400] },
  { at: "2026-12-01T01:00:00Z", values: [null, null] },
  { at: "2026-12-01T02:00:00Z", values: [900, 1_800] },
];

describe("LineChart", () => {
  it("reads out a moment with the keyboard, says where nothing was measured, and lists every number", () => {
    const { container } = render(<LineChart title="Over time" series={["Median", "p95"]} points={points} unit="ms" />);
    const chart = screen.getByRole("group", { name: "Over time" });

    fireEvent.focus(chart);
    expect(screen.getByText(/: Median 900 ms, p95 1,800 ms$/)).toBeInTheDocument();
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByText(/: Median Not measured, p95 Not measured$/)).toBeInTheDocument();
    fireEvent.blur(chart);

    // Two series, each broken in two by the gap.
    expect(container.querySelectorAll("polyline")).toHaveLength(4);
    const table = container.querySelector("table")!;
    expect(within(table).getAllByRole("row", { hidden: true })).toHaveLength(4);
  });
});
