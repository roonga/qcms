import { describe, expect, it } from "vitest";

import { levelOneOffset } from "./version-view";

describe("levelOneOffset", () => {
  it("lowers a stored document that still opens with an h1", () => {
    const document = { children: [{ props: { as: "h1" } }, { props: { as: "h2" } }] };
    expect(levelOneOffset(document)).toBe(1);
  });

  it("finds an h1 set by headingAs, however deep", () => {
    const document = { children: [{ children: [{ props: { headingAs: "h1" } }] }] };
    expect(levelOneOffset(document)).toBe(1);
  });

  it("leaves a document without an h1 as it is", () => {
    const document = { children: [{ props: { as: "h2" } }, { children: { props: {} } }] };
    expect(levelOneOffset(document)).toBe(0);
    expect(levelOneOffset(undefined)).toBe(0);
  });
});
