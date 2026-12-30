import { describe, expect, it } from "vitest";

import { formIdFromSlug } from "./draft.ts";
import {
  GENERATED_SHORT_NAME_MAX_LENGTH,
  languageNameOf,
  newFormFieldOf,
  shortNameEdited,
  shortNameForTitle,
  startShortName,
  titleChanged,
} from "./new-form.ts";

describe("the short name a title gives", () => {
  it.each([
    ["Vehicle insurance", "vehicle-insurance"],
    ["  Équipe Née: Sign-up 2027! ", "equipe-nee-sign-up-2027"],
    ["Crème brûlée & co.", "creme-brulee-co"],
    ["--Already--hyphenated--", "already-hyphenated"],
    ["日本語のフォーム", ""],
    ["", ""],
    ["!!!", ""],
  ])("%j gives %j", (title, expected) => {
    expect(shortNameForTitle(title)).toBe(expected);
  });

  it("stops at the generated limit and never ends on a hyphen", () => {
    const generated = shortNameForTitle(`${"a".repeat(47)} bcd`);
    expect(generated.length).toBeLessThanOrEqual(GENERATED_SHORT_NAME_MAX_LENGTH);
    expect(generated.endsWith("-")).toBe(false);
  });

  it("always gives a short name the create action accepts, or none", () => {
    for (const title of ["Ab", "Ünïcödé", "a b c", "x".repeat(200), "\u2014", "١٢٣", "ﬁle"]) {
      const generated = shortNameForTitle(title);
      if (generated !== "") expect(formIdFromSlug(generated)).not.toBe("");
    }
  });
});

describe("following the title", () => {
  it("follows from the start and as the title changes", () => {
    let state = startShortName("");
    state = titleChanged(state, "Patient intake");
    expect(state).toEqual({ value: "patient-intake", follows: true });
  });

  it("stops following once the author edits it", () => {
    const edited = shortNameEdited("intake");
    const state = titleChanged(edited, "Patient intake form");
    expect(state).toEqual({ value: "intake", follows: false });
  });

  it("follows again after a clear, from the next title change, not at once", () => {
    const cleared = shortNameEdited("");
    expect(cleared).toEqual({ value: "", follows: true });
    expect(titleChanged(cleared, "Patient intake")).toEqual({
      value: "patient-intake",
      follows: true,
    });
  });

  it("restores a returned submission, following only where the title gave it", () => {
    expect(startShortName("Patient intake", "patient-intake").follows).toBe(true);
    expect(startShortName("Patient intake", "intake").follows).toBe(false);
    expect(startShortName("Patient intake", "")).toEqual({ value: "", follows: true });
  });
});

describe("where a create refusal is shown", () => {
  it.each([
    ["FORM_SLUG_TAKEN", "slug"],
    ["FORM_ID_TAKEN", "slug"],
    ["INVALID_FORM_ID", "slug"],
    ["INVALID_DEFAULT_LOCALE", "defaultLocale"],
    ["WORKSPACE_ARCHIVED", undefined],
    [undefined, undefined],
  ])("%s belongs to %s", (code, expected) => {
    expect(newFormFieldOf(code)).toBe(expected);
  });
});

describe("the language a code names", () => {
  it("names a code written the way the API stores it", () => {
    expect(languageNameOf("en")).toBe("English");
    expect(languageNameOf("fr-CA")).toBe("Canadian French");
  });

  it("names nothing for a code the API would refuse or cannot read", () => {
    for (const code of ["EN", "fr-ca", "english", "", "e"]) {
      expect(languageNameOf(code)).toBeUndefined();
    }
  });
});
