import { describe, expect, it } from "vitest";

import { addDays, addMonths, daysBetween, endOfDay, parseCalendarDate, toCalendarDate, toInstant } from "@/lib/dates";

const JAKARTA = "Asia/Jakarta";

describe("calendar dates", () => {
  it("reads the date on the wall in the given zone", () => {
    const instant = new Date("2026-12-31T17:30:00Z");
    expect(toCalendarDate(instant, JAKARTA)).toBe("2027-01-01");
    expect(toCalendarDate(instant, "America/New_York")).toBe("2026-12-31");
  });

  it("converts a date to the first and last second of its day", () => {
    expect(toInstant("2026-12-24", JAKARTA).toISOString()).toBe("2026-12-23T17:00:00.000Z");
    expect(endOfDay("2026-12-24", JAKARTA).toISOString()).toBe("2026-12-24T16:59:59.000Z");
  });

  it("round-trips every day of a year in zones with and without DST", () => {
    for (const zone of [JAKARTA, "Asia/Jayapura", "America/New_York", "Europe/London", "Australia/Lord_Howe", "UTC"]) {
      for (let date = "2026-01-01"; date < "2027-01-01"; date = addDays(date, 1)) {
        expect(toCalendarDate(toInstant(date, zone), zone), `${date} ${zone}`).toBe(date);
        expect(toCalendarDate(endOfDay(date, zone), zone), `${date} ${zone} end`).toBe(date);
      }
    }
  });

  it("caps month ends and returns to the anchor day afterwards", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-02-28", 1, 31)).toBe("2026-03-31");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
  });

  it("counts days and rejects dates that do not exist", () => {
    expect(daysBetween("2026-12-24", "2027-01-01")).toBe(8);
    expect(daysBetween("2026-03-02", "2026-02-28")).toBe(-2);
    expect(parseCalendarDate("2026-02-29")).toBeNull();
    expect(parseCalendarDate("2026-2-1")).toBeNull();
    expect(() => addDays("nope", 1)).toThrow(RangeError);
  });
});
