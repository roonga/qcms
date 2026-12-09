import { describe, expect, it } from "vitest";

import { formTabHref, formTabOf } from "./form-tabs.ts";

describe("the tabs of one form", () => {
  it("names the tab each authoring screen is", () => {
    expect(formTabOf("/forms/frm_a")).toBe("builder");
    expect(formTabOf("/forms/frm_a/rules")).toBe("rules");
    expect(formTabOf("/forms/frm_a/preview")).toBe("preview");
    expect(formTabOf("/forms/frm_a/versions")).toBe("versions");
    expect(formTabOf("/forms/frm_a/versions/3")).toBe("versions");
  });

  it("keeps Form details current on the screens its heading row opens", () => {
    expect(formTabOf("/forms/frm_a/publish")).toBe("builder");
    expect(formTabOf("/forms/frm_a/move")).toBe("builder");
  });

  it("draws no tabs on the agent builder, New form or the list", () => {
    expect(formTabOf("/forms/frm_a/build")).toBeUndefined();
    expect(formTabOf("/forms/new")).toBeUndefined();
    expect(formTabOf("/forms/new/build")).toBeUndefined();
    expect(formTabOf("/forms")).toBeUndefined();
    expect(formTabOf(null)).toBeUndefined();
  });

  it("links each tab to its own address", () => {
    expect(formTabHref("frm_a", "builder")).toBe("/forms/frm_a");
    expect(formTabHref("frm_a", "versions")).toBe("/forms/frm_a/versions");
  });
});
