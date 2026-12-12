import { describe, expect, it } from "vitest";

import {
  DATE_OFFSET_CAPS,
  DATE_OFFSET_UNITS,
  DateBound,
  addDateOffset,
  dateOffsetAmount,
  isRelativeDateBound,
  parseQuestionDefinition,
  resolveDateBound,
  type DateOffsetUnit,
} from "./index.js";

function dateQuestion(constraints: Record<string, unknown>): unknown {
  return {
    type: "date",
    questionId: "q_dob",
    label: { en: "Date of birth" },
    constraints,
  };
}

function refusalCodes(constraints: Record<string, unknown>): readonly string[] {
  const result = parseQuestionDefinition(dateQuestion(constraints));
  return result.ok ? [] : result.error.map((error) => error.code);
}

describe("DateBound", () => {
  it("accepts a literal day and a relative bound", () => {
    expect(DateBound.safeParse("2026-12-04").success).toBe(true);
    expect(DateBound.safeParse({ relativeTo: "today" }).success).toBe(true);
    expect(
      DateBound.safeParse({ relativeTo: "today", offset: { unit: "years", amount: -18 } }).success,
    ).toBe(true);
  });

  it("refuses anything else relative, and an unknown member", () => {
    expect(DateBound.safeParse({ relativeTo: "tomorrow" }).success).toBe(false);
    expect(DateBound.safeParse({ relativeTo: "today", unit: "days" }).success).toBe(false);
    expect(
      DateBound.safeParse({ relativeTo: "today", offset: { unit: "weeks", amount: 1 } }).success,
    ).toBe(false);
    expect(
      DateBound.safeParse({ relativeTo: "today", offset: { unit: "days", amount: 1.5 } }).success,
    ).toBe(false);
  });

  it("tells the two arms apart and reads an absent offset as zero", () => {
    expect(isRelativeDateBound("2026-12-04")).toBe(false);
    expect(isRelativeDateBound({ relativeTo: "today" })).toBe(true);
    expect(dateOffsetAmount({ relativeTo: "today" })).toBe(0);
    expect(dateOffsetAmount({ relativeTo: "today", offset: { unit: "days", amount: -3 } })).toBe(
      -3,
    );
  });
});

describe("the offset caps", () => {
  it("are 200 years read three ways", () => {
    expect(DATE_OFFSET_CAPS).toEqual({ days: 73_050, months: 2_400, years: 200 });
    expect([...DATE_OFFSET_UNITS]).toEqual(["days", "months", "years"]);
  });

  it("refuse a zero amount, in either bound", () => {
    expect(
      refusalCodes({ min: { relativeTo: "today", offset: { unit: "days", amount: 0 } } }),
    ).toEqual(["DATE_OFFSET_AMOUNT_ZERO"]);
    expect(
      refusalCodes({ max: { relativeTo: "today", offset: { unit: "years", amount: 0 } } }),
    ).toEqual(["DATE_OFFSET_AMOUNT_ZERO"]);
  });

  it.each(DATE_OFFSET_UNITS)("accept the cap and refuse one past it in %s", (unit) => {
    const cap = DATE_OFFSET_CAPS[unit];
    expect(refusalCodes({ max: { relativeTo: "today", offset: { unit, amount: cap } } })).toEqual(
      [],
    );
    expect(refusalCodes({ max: { relativeTo: "today", offset: { unit, amount: -cap } } })).toEqual(
      [],
    );
    expect(
      refusalCodes({ max: { relativeTo: "today", offset: { unit, amount: cap + 1 } } }),
    ).toEqual(["DATE_OFFSET_ABOVE_CAP"]);
    expect(
      refusalCodes({ max: { relativeTo: "today", offset: { unit, amount: -(cap + 1) } } }),
    ).toEqual(["DATE_OFFSET_ABOVE_CAP"]);
  });

  it("report both bounds at once", () => {
    expect(
      refusalCodes({
        min: { relativeTo: "today", offset: { unit: "days", amount: 0 } },
        max: { relativeTo: "today", offset: { unit: "days", amount: 73_051 } },
      }),
    ).toEqual(["DATE_OFFSET_AMOUNT_ZERO", "DATE_OFFSET_ABOVE_CAP"]);
  });
});

describe("MIN_ABOVE_MAX over date bounds", () => {
  it("compares two literals as it always has", () => {
    expect(refusalCodes({ min: "2030-01-01", max: "2020-12-31" })).toEqual(["MIN_ABOVE_MAX"]);
    expect(refusalCodes({ min: "2020-12-31", max: "2030-01-01" })).toEqual([]);
  });

  it("compares two relative bounds in one unit by amount", () => {
    expect(
      refusalCodes({
        min: { relativeTo: "today", offset: { unit: "days", amount: 5 } },
        max: { relativeTo: "today", offset: { unit: "days", amount: 2 } },
      }),
    ).toEqual(["MIN_ABOVE_MAX"]);
    expect(
      refusalCodes({
        min: { relativeTo: "today", offset: { unit: "days", amount: 2 } },
        max: { relativeTo: "today", offset: { unit: "days", amount: 5 } },
      }),
    ).toEqual([]);
  });

  it("reads an offsetless bound as zero in the other bound's unit", () => {
    expect(
      refusalCodes({
        min: { relativeTo: "today", offset: { unit: "months", amount: 1 } },
        max: { relativeTo: "today" },
      }),
    ).toEqual(["MIN_ABOVE_MAX"]);
    expect(
      refusalCodes({
        min: { relativeTo: "today" },
        max: { relativeTo: "today", offset: { unit: "months", amount: 1 } },
      }),
    ).toEqual([]);
  });

  it("judges no pair that needs the day", () => {
    expect(
      refusalCodes({
        min: { relativeTo: "today", offset: { unit: "years", amount: 1 } },
        max: { relativeTo: "today", offset: { unit: "days", amount: 1 } },
      }),
    ).toEqual([]);
    expect(refusalCodes({ min: { relativeTo: "today" }, max: "2020-01-01" })).toEqual([]);
  });

  it("accepts a valid pair whose amounts would read the wrong way round", () => {
    // Two days after today is before one month after today, so comparing the
    // amounts alone (2 against 1) would refuse a window that is in fact ordered.
    expect(
      refusalCodes({
        min: { relativeTo: "today", offset: { unit: "days", amount: 2 } },
        max: { relativeTo: "today", offset: { unit: "months", amount: 1 } },
      }),
    ).toEqual([]);
  });
});

describe("addDateOffset", () => {
  const table: readonly [string, DateOffsetUnit, number, string][] = [
    ["2026-12-04", "days", 1, "2026-12-05"],
    ["2026-12-04", "days", -1, "2026-12-03"],
    ["2026-12-04", "days", 90, "2027-03-04"],
    ["2026-12-31", "days", 1, "2027-01-01"],
    ["2027-01-01", "days", -1, "2026-12-31"],
    ["2028-02-28", "days", 1, "2028-02-29"],
    ["2026-02-28", "days", 1, "2026-03-01"],
    ["2026-03-31", "months", -1, "2026-02-28"],
    ["2028-03-31", "months", -1, "2028-02-29"],
    ["2026-08-31", "months", 1, "2026-09-30"],
    ["2026-01-31", "months", 1, "2026-02-28"],
    ["2026-12-04", "months", 1, "2027-01-04"],
    ["2026-01-04", "months", -1, "2025-12-04"],
    ["2026-12-04", "months", 24, "2028-12-04"],
    ["2028-02-29", "years", -18, "2010-02-28"],
    ["2026-02-28", "years", -18, "2008-02-28"],
    ["2026-03-01", "years", -18, "2008-03-01"],
    ["2024-02-29", "years", 4, "2028-02-29"],
    ["2026-12-04", "years", 200, "2226-12-04"],
    ["2026-12-04", "years", -200, "1826-12-04"],
  ];

  it.each(table)("%s %s %d is %s", (date, unit, amount, expected) => {
    expect(addDateOffset(date, unit, amount)).toBe(expected);
  });

  it.each(DATE_OFFSET_UNITS)("is a no-op for a zero amount in %s", (unit) => {
    expect(addDateOffset("2026-02-28", unit, 0)).toBe("2026-02-28");
  });

  it("clamps rather than leaving the four-digit encoding", () => {
    expect(addDateOffset("9999-12-31", "days", 1)).toBe("9999-12-31");
    expect(addDateOffset("0001-01-01", "days", -1)).toBe("0001-01-01");
    expect(addDateOffset("9999-01-01", "years", 200)).toBe("9999-12-31");
    expect(addDateOffset("0001-01-01", "years", -200)).toBe("0001-01-01");
  });
});

describe("resolveDateBound", () => {
  it("hands a literal bound back untouched", () => {
    expect(resolveDateBound("2020-01-01", "2026-12-04")).toBe("2020-01-01");
  });

  it("is today itself when the bound carries no offset", () => {
    expect(resolveDateBound({ relativeTo: "today" }, "2026-12-04")).toBe("2026-12-04");
  });

  it("applies the offset to the supplied day", () => {
    expect(
      resolveDateBound(
        { relativeTo: "today", offset: { unit: "years", amount: -18 } },
        "2026-12-04",
      ),
    ).toBe("2008-12-04");
  });
});
