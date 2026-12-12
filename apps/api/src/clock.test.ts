import { describe, expect, it } from "vitest";

import { calendarDate, type Clock } from "./clock.js";

function fixedClock(iso: string): Clock {
  return { now: () => new Date(iso) };
}

describe("calendarDate", () => {
  it("reads the day in UTC by default", () => {
    expect(calendarDate(fixedClock("2026-12-04T11:30:00Z"), "UTC")).toBe("2026-12-04");
  });

  it("reads it in the configured zone, which can be another day entirely", () => {
    const clock = fixedClock("2026-12-04T11:30:00Z");
    // One zone is already on the 5th and the other still on the 4th at that instant.
    expect(calendarDate(clock, "Pacific/Kiritimati")).toBe("2026-12-05");
    expect(calendarDate(clock, "Pacific/Niue")).toBe("2026-12-04");
  });

  it("crosses midnight in the configured zone rather than in UTC", () => {
    const clock = fixedClock("2026-12-04T23:30:00-05:00");
    expect(calendarDate(clock, "UTC")).toBe("2026-12-05");
    expect(calendarDate(clock, "America/New_York")).toBe("2026-12-04");
  });

  it("pads to a fixed-width ISO day, which is what the kernel parses", () => {
    expect(calendarDate(fixedClock("2026-01-05T00:00:00Z"), "UTC")).toBe("2026-01-05");
  });

  it("is the day the kernel accepts, for every zone the runtime offers", () => {
    // Assembled from the parts, so no locale's separators or field order can reach
    // the result. A bound resolves against this exact shape or not at all.
    const clock = fixedClock("2026-03-09T13:45:00Z");
    for (const zone of ["UTC", "Asia/Kolkata", "Pacific/Chatham", "America/Sao_Paulo"]) {
      expect(calendarDate(clock, zone)).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    }
  });

  it("throws on a zone the runtime cannot resolve rather than inventing a day", () => {
    expect(() => calendarDate(fixedClock("2026-12-04T00:00:00Z"), "Mars/Olympus")).toThrow();
  });
});
