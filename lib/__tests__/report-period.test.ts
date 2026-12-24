import { describe, expect, it } from "vitest";

import { chartScale } from "@/lib/chart-scale";
import { monthsOf, parsePeriod } from "@/lib/reports/period";

const at = (period: string, today: string, extra: Record<string, string> = {}) => {
  const { from, to, preset } = parsePeriod({ period, ...extra }, today, "this-month");
  return [preset, from, to];
};

describe("parsePeriod", () => {
  it.each([
    ["this-month", "2026-02-10", "2026-02-01", "2026-02-28"],
    ["last-month", "2026-01-31", "2025-12-01", "2025-12-31"],
    ["last-month", "2024-03-31", "2024-02-01", "2024-02-29"],
    ["this-quarter", "2026-12-24", "2026-10-01", "2026-12-31"],
    ["last-quarter", "2026-02-01", "2025-10-01", "2025-12-31"],
    ["this-year", "2026-12-31", "2026-01-01", "2026-12-31"],
    ["last-year", "2026-01-01", "2025-01-01", "2025-12-31"],
  ])("%s on %s", (preset, today, from, to) => {
    expect(at(preset, today)).toEqual([preset, from, to]);
  });

  it("takes a custom range and falls back when it is unusable", () => {
    expect(at("custom", "2026-12-24", { from: "2026-03-05", to: "2026-03-05" })).toEqual(["custom", "2026-03-05", "2026-03-05"]);
    for (const extra of [{}, { from: "2026-03-05" }, { from: "2026-03-06", to: "2026-03-05" }, { from: "2026-02-30", to: "2026-03-05" }] as Array<Record<string, string>>) {
      expect(at("custom", "2026-12-24", extra)).toEqual(["this-month", "2026-12-01", "2026-12-31"]);
    }
    expect(at("forever", "2026-12-24")[0]).toBe("this-month");
  });

  it("limits a custom range to ten years", () => {
    const [, from, to] = at("custom", "2026-12-24", { from: "0001-01-01", to: "2026-12-24" });
    expect([from, to]).toEqual(["2017-01-01", "2026-12-24"]);
    expect(monthsOf({ from, to })).toHaveLength(120);
  });
});

describe("monthsOf", () => {
  it("lists every month the range touches", () => {
    expect(monthsOf({ from: "2025-11-30", to: "2026-01-01" })).toEqual(["2025-11-01", "2025-12-01", "2026-01-01"]);
  });
});

describe("chartScale", () => {
  it("uses round steps that include zero and every value", () => {
    expect(chartScale([12_800_000, 3_000_000])).toEqual({ min: 0, max: 15_000_000, ticks: [0, 5_000_000, 10_000_000, 15_000_000] });
    expect(chartScale([-3, 7])).toEqual({ min: -5, max: 10, ticks: [-5, 0, 5, 10] });
    expect(chartScale([-40])).toMatchObject({ min: -40, max: 0 });
    expect(chartScale([0, 0])).toEqual({ min: 0, max: 1, ticks: [0] });
    expect(chartScale([])).toMatchObject({ max: 1 });
  });
});
