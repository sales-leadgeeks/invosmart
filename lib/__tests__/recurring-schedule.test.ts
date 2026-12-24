import { describe, expect, it } from "vitest";

import { FREQUENCIES, frequencyOf, nextPosition, occurrenceOn, RECURRENCES, upcoming } from "@/lib/recurring/schedule";

const monthly = { ...RECURRENCES.monthly, startOn: "2027-01-31", endOn: null };

describe("recurring schedule", () => {
  it("keeps the day of the month through shorter months and leap years", () => {
    expect(upcoming(monthly, 0, 5)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
    expect(occurrenceOn({ ...monthly, startOn: "2028-01-30" }, 1)).toBe("2028-02-29");
    expect(upcoming({ ...RECURRENCES.yearly, startOn: "2028-02-29", endOn: null }, 0, 5)).toEqual(["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
  });

  it("counts weeks across months and years", () => {
    expect(upcoming({ ...RECURRENCES.biweekly, startOn: "2026-12-24", endOn: null }, 0, 3)).toEqual(["2026-12-24", "2027-01-07", "2027-01-21"]);
  });

  it("stops after the end date, which is included", () => {
    expect(upcoming({ ...monthly, endOn: "2027-03-31" }, 0, 9)).toHaveLength(3);
    expect(upcoming({ ...monthly, endOn: "2027-03-30" }, 0, 9)).toHaveLength(2);
  });

  it("skips to the first occurrence on or after a date", () => {
    expect(nextPosition(monthly, 1, "2027-04-30")).toBe(3);
    expect(nextPosition(monthly, 1, "2027-05-01")).toBe(4);
    expect(nextPosition(monthly, 5, "2027-01-01")).toBe(5);
    const ended = { ...monthly, endOn: "2027-02-28" };
    expect(occurrenceOn(ended, nextPosition(ended, 0, "2030-01-01"))).toBeNull();
  });

  it("maps every frequency to its columns and back", () => {
    for (const frequency of FREQUENCIES) expect(frequencyOf(RECURRENCES[frequency])).toBe(frequency);
  });
});
