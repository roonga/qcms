import { describe, expect, it } from "vitest";

import {
  isBulkEraseConfirmed,
  pageSelection,
  toggleAllSelected,
  toggleSelected,
} from "./bulk-selection.ts";

const PAGE = ["ses_a", "ses_b", "ses_c"];

describe("the bulk erase selection (issue #1386)", () => {
  it("adds and removes one row, keeping the page's order", () => {
    expect(toggleSelected(["ses_c"], PAGE, "ses_a", true)).toEqual(["ses_a", "ses_c"]);
    expect(toggleSelected(["ses_a", "ses_c"], PAGE, "ses_a", false)).toEqual(["ses_c"]);
  });

  it("never carries an id that is not on the page shown", () => {
    expect(toggleSelected(["ses_gone"], PAGE, "ses_b", true)).toEqual(["ses_b"]);
  });

  it("selects and clears the whole page", () => {
    expect(toggleAllSelected(PAGE, true)).toEqual(PAGE);
    expect(toggleAllSelected(PAGE, false)).toEqual([]);
  });

  it("says whether none, some or all of the page is selected", () => {
    expect(pageSelection([], PAGE)).toBe("none");
    expect(pageSelection(["ses_b"], PAGE)).toBe("some");
    expect(pageSelection(PAGE, PAGE)).toBe("all");
  });

  it("confirms only on the form's exact name", () => {
    expect(isBulkEraseConfirmed(" intake ", "intake")).toBe(true);
    expect(isBulkEraseConfirmed("Intake", "intake")).toBe(false);
    expect(isBulkEraseConfirmed("", "")).toBe(false);
  });
});
