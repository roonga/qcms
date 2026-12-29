import { describe, expect, it } from "vitest";

import { contentLanguage } from "./content-language.ts";

describe("the language a form's own text is marked with", () => {
  it("keeps the form's tag, canonicalised, with the direction its script runs", () => {
    expect(contentLanguage("en-AU")).toEqual({ lang: "en-AU", dir: "ltr" });
    expect(contentLanguage("fr-ca")).toEqual({ lang: "fr-CA", dir: "ltr" });
  });

  it("marks a right-to-left language as such", () => {
    expect(contentLanguage("ar")).toEqual({ lang: "ar", dir: "rtl" });
    expect(contentLanguage("he-IL")).toEqual({ lang: "he-IL", dir: "rtl" });
  });

  it("marks nothing for a missing or malformed tag", () => {
    expect(contentLanguage(undefined)).toBeUndefined();
    expect(contentLanguage(null)).toBeUndefined();
    expect(contentLanguage("  ")).toBeUndefined();
    expect(contentLanguage("not a tag")).toBeUndefined();
  });
});
