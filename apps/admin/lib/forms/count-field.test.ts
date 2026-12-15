import { describe, expect, it } from "vitest";

import { earlierPaginatingGroup, parseCountText } from "./count-field.ts";
import type { DraftGroup, DraftStep } from "./types.ts";

describe("reading a count box", () => {
  it("accepts a whole number at or above the floor", () => {
    expect(parseCountText("3", 1, false)).toEqual({ ok: true, value: 3 });
    expect(parseCountText(" 0 ", 0, false)).toEqual({ ok: true, value: 0 });
  });

  it("refuses letters and fractions instead of swallowing them", () => {
    expect(parseCountText("3a", 1, false)).toMatchObject({
      ok: false,
      error: "forms.group.countWhole",
    });
    expect(parseCountText("2.5", 1, false)).toMatchObject({
      ok: false,
      error: "forms.group.countWhole",
    });
    expect(parseCountText("-1", 0, false)).toMatchObject({
      ok: false,
      error: "forms.group.countWhole",
    });
  });

  it("refuses a value under the floor instead of clamping it, so max 0 never becomes 1", () => {
    expect(parseCountText("0", 1, true)).toEqual({
      ok: false,
      error: "forms.group.countAtLeast",
      floor: 1,
    });
  });

  it("lets an optional box be cleared and refuses clearing a required one", () => {
    expect(parseCountText("", 1, true)).toEqual({ ok: true, value: undefined });
    expect(parseCountText("  ", 1, false)).toMatchObject({
      ok: false,
      error: "forms.group.countRequired",
    });
  });
});

function group(groupId: string, presentation: DraftGroup["presentation"]): DraftGroup {
  return {
    groupId,
    label: { en: groupId },
    count: { source: "fixed", count: 1 },
    presentation,
    items: [],
  } as unknown as DraftGroup;
}

describe("which group paginates a step", () => {
  const step: DraftStep = {
    stepId: "stp_a",
    title: { en: "A" },
    items: [group("grp_one", "perInstanceStep"), group("grp_two", "perInstanceStep")],
  };

  it("names the earlier paginating group to the later one", () => {
    expect(earlierPaginatingGroup(step, "grp_two")?.groupId).toBe("grp_one");
  });

  it("names nothing to the first one", () => {
    expect(earlierPaginatingGroup(step, "grp_one")).toBeUndefined();
  });
});
