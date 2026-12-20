import { describe, expect, it } from "vitest";

import {
  DATE_OFFSET_CAPS,
  dateBoundMode,
  fixedBoundOf,
  offsetDraftOf,
  offsetFromDraft,
  relativeBoundDigest,
  relativeBoundPhrase,
  relativeBoundsAsWritten,
  relativeBoundOf,
} from "./date-bounds.ts";
import { questionPanels } from "./panels.ts";
import type { QuestionDefinitionView } from "./types.ts";

describe("dateBoundMode", () => {
  it("reads a literal day as a fixed bound", () => {
    expect(dateBoundMode("2026-01-01")).toBe("fixed");
  });

  it("reads a bare relative bound as today", () => {
    expect(dateBoundMode({ relativeTo: "today" })).toBe("today");
  });

  it("reads a relative bound carrying an offset as an interval", () => {
    expect(dateBoundMode({ relativeTo: "today", offset: { unit: "days", amount: -7 } })).toBe(
      "offset",
    );
  });

  it("reads an absent or blank bound as no bound", () => {
    expect(dateBoundMode(undefined)).toBe("none");
    expect(dateBoundMode("")).toBe("none");
  });
});

describe("reading one bound shape without mistaking it for the other", () => {
  it("returns a relative bound only for a relative bound", () => {
    expect(relativeBoundOf({ relativeTo: "today" })).toEqual({ relativeTo: "today" });
    expect(relativeBoundOf("2026-01-01")).toBeUndefined();
  });

  it("returns a fixed day only for a non-empty string, and null for the rest", () => {
    expect(fixedBoundOf("2026-01-01")).toBe("2026-01-01");
    expect(fixedBoundOf("")).toBeNull();
    expect(fixedBoundOf({ relativeTo: "today" })).toBeNull();
  });
});

describe("the interval draft the editor edits", () => {
  it("splits a negative amount into a magnitude and a direction", () => {
    expect(offsetDraftOf({ relativeTo: "today", offset: { unit: "years", amount: -18 } })).toEqual({
      unit: "years",
      magnitude: 18,
      direction: "before",
    });
  });

  it("reads a positive amount as an interval after today", () => {
    expect(offsetDraftOf({ relativeTo: "today", offset: { unit: "days", amount: 90 } })).toEqual({
      unit: "days",
      magnitude: 90,
      direction: "after",
    });
  });

  it("offers a usable default for a bound that carries no interval yet", () => {
    expect(offsetDraftOf({ relativeTo: "today" })).toEqual({
      unit: "years",
      magnitude: 1,
      direction: "before",
    });
  });

  it("rebuilds a signed amount from the draft", () => {
    expect(offsetFromDraft({ unit: "months", magnitude: 6, direction: "before" })).toEqual({
      unit: "months",
      amount: -6,
    });
    expect(offsetFromDraft({ unit: "months", magnitude: 6, direction: "after" })).toEqual({
      unit: "months",
      amount: 6,
    });
  });

  it("writes no interval for a cleared or zero amount, which the kernel refuses", () => {
    expect(offsetFromDraft({ unit: "days", magnitude: 0, direction: "after" })).toBeUndefined();
    expect(
      offsetFromDraft({ unit: "days", magnitude: Number.NaN, direction: "after" }),
    ).toBeUndefined();
  });

  it("truncates a fractional amount rather than sending one the kernel would refuse", () => {
    expect(offsetFromDraft({ unit: "days", magnitude: 7.9, direction: "after" })).toEqual({
      unit: "days",
      amount: 7,
    });
  });

  it("caps each unit where the kernel caps it", () => {
    expect(DATE_OFFSET_CAPS).toEqual({ days: 73_050, months: 2_400, years: 200 });
  });
});

describe("the digest names the interval, never a resolved day", () => {
  it("names today itself for each end", () => {
    expect(relativeBoundDigest({ relativeTo: "today" }, true)).toBe("from today");
    expect(relativeBoundDigest({ relativeTo: "today" }, false)).toBe("to today");
  });

  it("names how far and which way", () => {
    expect(
      relativeBoundDigest({ relativeTo: "today", offset: { unit: "years", amount: -18 } }, false),
    ).toBe("to 18 years before today");
    expect(
      relativeBoundDigest({ relativeTo: "today", offset: { unit: "days", amount: 90 } }, true),
    ).toBe("from 90 days after today");
  });

  it("names the bound without a preposition, which is what a message reads", () => {
    expect(relativeBoundPhrase({ relativeTo: "today" })).toBe("today");
    expect(
      relativeBoundPhrase({ relativeTo: "today", offset: { unit: "years", amount: -18 } }),
    ).toBe("18 years before today");
    expect(relativeBoundPhrase({ relativeTo: "today", offset: { unit: "days", amount: 1 } })).toBe(
      "1 day after today",
    );
  });

  it("keeps the unit singular for an interval of one", () => {
    expect(
      relativeBoundDigest({ relativeTo: "today", offset: { unit: "years", amount: -1 } }, false),
    ).toBe("to 1 year before today");
    expect(
      relativeBoundDigest({ relativeTo: "today", offset: { unit: "months", amount: 1 } }, true),
    ).toBe("from 1 month after today");
    expect(
      relativeBoundDigest({ relativeTo: "today", offset: { unit: "days", amount: -1 } }, true),
    ).toBe("from 1 day before today");
  });
});

function dateQuestion(constraints: QuestionDefinitionView["constraints"]): QuestionDefinitionView {
  return { questionId: "q_when", type: "date", label: { en: "When" }, required: true, constraints };
}

describe("the constraints panel digest", () => {
  function digestOf(definition: QuestionDefinitionView): string {
    const panel = questionPanels(definition).find((one) => one.id === "constraints");
    return panel?.digest ?? "";
  }

  it("reads a relative pair as two intervals", () => {
    expect(
      digestOf(
        dateQuestion({
          min: { relativeTo: "today" },
          max: { relativeTo: "today", offset: { unit: "days", amount: 90 } },
        }),
      ),
    ).toBe("from today, to 90 days after today");
  });

  it("still formats a literal day beside a relative one", () => {
    expect(digestOf(dateQuestion({ min: "2000-01-01", max: { relativeTo: "today" } }))).toBe(
      "from 1 Jan 2000, to today",
    );
  });
});

describe("relativeBoundsAsWritten (issue #1516)", () => {
  it("names both bounds as written, never as a day", () => {
    expect(
      relativeBoundsAsWritten({
        min: { relativeTo: "today", offset: { unit: "years", amount: -1 } },
        max: { relativeTo: "today" },
      }),
    ).toBe("Allowed dates, as written: from 1 year before today to today.");
  });

  it("names one bound alone", () => {
    expect(
      relativeBoundsAsWritten({
        max: { relativeTo: "today", offset: { unit: "days", amount: 90 } },
      }),
    ).toBe("Allowed dates, as written: to 90 days after today.");
  });

  it("is nothing with no relative bound", () => {
    expect(relativeBoundsAsWritten({})).toBeUndefined();
  });
});
