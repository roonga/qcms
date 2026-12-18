import { describe, expect, it } from "vitest";

import {
  entryCursor,
  entryPosition,
  traversal,
  undoDistance,
  viewAddress,
  viewState,
} from "./step-history";

describe("step history", () => {
  it("addresses a view by its cursor, inside the environment's base path", () => {
    expect(viewAddress("", "ses_1", 2)).toBe("/s/ses_1?step=2");
    expect(viewAddress("/test", "ses_1", 0)).toBe("/test/s/ses_1?step=0");
  });

  it("reads the cursor from the entry's state first", () => {
    expect(entryCursor(viewState(3, 0), "http://portal.invalid/s/ses_1?step=1")).toBe(3);
  });

  it("falls back to the address when the state names no cursor", () => {
    expect(entryCursor({ __NA: true }, "http://portal.invalid/s/ses_1?step=4")).toBe(4);
    expect(entryCursor(null, "http://portal.invalid/s/ses_1")).toBeUndefined();
  });

  it.each([
    [{ qcmsStep: -1 }, "http://portal.invalid/s/ses_1"],
    [{ qcmsStep: 1.5 }, "http://portal.invalid/s/ses_1"],
    [{ qcmsStep: "2" }, "http://portal.invalid/s/ses_1"],
    [null, "http://portal.invalid/s/ses_1?step=-1"],
    [null, "http://portal.invalid/s/ses_1?step=1234567"],
    [null, "not a url"],
  ])("names no cursor for %j at %s", (state, href) => {
    expect(entryCursor(state, href)).toBeUndefined();
  });

  it("reads an entry's position only from the flow's own state", () => {
    expect(entryPosition(viewState(1, 4))).toBe(4);
    expect(entryPosition({ qcmsEntry: 1.5 })).toBeUndefined();
    expect(entryPosition({ __NA: true })).toBeUndefined();
    expect(entryPosition(null)).toBeUndefined();
  });

  it("maps an entry behind the shown view to Back, ahead to Forward, and itself to nothing", () => {
    expect(traversal(2, 1)).toBe("back");
    expect(traversal(2, 0)).toBe("back");
    expect(traversal(2, 3)).toBe("forward");
    expect(traversal(2, 5)).toBe("forward");
    expect(traversal(2, 2)).toBe("none");
    expect(traversal(2, undefined)).toBe("none");
  });

  it("undoes a refused move back to the entry that was shown", () => {
    expect(undoDistance(3, 4, "forward")).toBe(-1);
    expect(undoDistance(3, 2, "back")).toBe(1);
    expect(undoDistance(5, 2, "back")).toBe(3);
  });

  it("undoes one entry against the press when an entry carries no position", () => {
    expect(undoDistance(undefined, 4, "forward")).toBe(-1);
    expect(undoDistance(3, undefined, "back")).toBe(1);
  });
});
