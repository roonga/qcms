import { describe, expect, it } from "vitest";

import {
  builderPublishHref,
  editByHandHref,
  publishReturnHref,
  rememberedBuilderReturn,
} from "./build-return.ts";

const FORM = "frm_alpha";
const BUILD = "/forms/frm_alpha/build";
const FORM_PAGE = "/forms/frm_alpha";

describe("the publish wizard's returnTo", () => {
  it("is absent when none was asked for", () => {
    expect(publishReturnHref(FORM, undefined)).toBeUndefined();
  });

  it("honours this form's own build screen", () => {
    expect(publishReturnHref(FORM, BUILD)).toBe(BUILD);
    expect(publishReturnHref(FORM, [BUILD])).toBe(BUILD);
  });

  it.each([
    ["an absolute URL", "https://evil.example/forms/frm_alpha/build"],
    ["an absolute URL on the admin's own scheme", "http://localhost/forms/frm_alpha/build"],
    ["a protocol-relative URL", "//evil.example/forms/frm_alpha/build"],
    ["another form's builder", "/forms/frm_beta/build"],
    ["an encoded slash", "/forms/frm_alpha%2Fbuild"],
    ["an encoded backslash", "/forms/frm_alpha/build%5C"],
    ["a backslash path", "/\\evil.example/forms/frm_alpha/build"],
    ["an encoded form id segment", "/forms%2Ffrm_alpha%2Fbuild"],
    ["the form page", FORM_PAGE],
    ["another path of the same form", "/forms/frm_alpha/versions"],
    ["a trailing slash", `${BUILD}/`],
    ["a query on the path", `${BUILD}?x=1`],
    ["a fragment on the path", `${BUILD}#top`],
    ["a dot segment", "/forms/frm_alpha/../frm_alpha/build"],
    ["an empty value", ""],
    ["two values", [BUILD, BUILD]],
  ])("refuses %s and falls back to the form page", (_name, raw) => {
    expect(publishReturnHref(FORM, raw)).toBe(FORM_PAGE);
  });

  it("compares against the encoded id, so an id needing escapes still round-trips", () => {
    expect(publishReturnHref("frm a", "/forms/frm%20a/build")).toBe("/forms/frm%20a/build");
    expect(publishReturnHref("frm a", "/forms/frm a/build")).toBe("/forms/frm%20a");
  });

  it("is what the builder's Publish asks for", () => {
    const url = new URL(builderPublishHref(FORM), "https://admin.example");
    expect(url.pathname).toBe("/forms/frm_alpha/publish");
    expect(publishReturnHref(FORM, url.searchParams.get("returnTo") ?? undefined)).toBe(BUILD);
  });
});

describe("Edit by hand from the builder", () => {
  it("returns a new form to the New form screen", () => {
    expect(editByHandHref(null, "/forms")).toBe("/forms/new");
    expect(editByHandHref(null, null)).toBe("/forms/new");
  });

  it.each([
    ["Form details", FORM_PAGE],
    ["Rules", "/forms/frm_alpha/rules"],
    ["Preview", "/forms/frm_alpha/preview"],
    ["Versions", "/forms/frm_alpha/versions"],
    ["Versions with a query", "/forms/frm_alpha/versions?v=2"],
  ])("returns to %s when the tab came from there", (_name, cameFrom) => {
    expect(editByHandHref(FORM, cameFrom)).toBe(cameFrom);
  });

  it.each([
    ["nothing recorded", null],
    ["the forms list", "/forms"],
    ["the New form screen", "/forms/new"],
    ["another form", "/forms/frm_beta"],
    ["another form's Rules", "/forms/frm_beta/rules"],
    ["the publish wizard", "/forms/frm_alpha/publish"],
    ["an unrelated screen", "/questions"],
    ["another origin", "https://evil.example/forms/frm_alpha"],
    ["a protocol-relative address", "//evil.example/forms/frm_alpha"],
    ["a relative address", "forms"],
  ])("lands on Form details from %s", (_name, cameFrom) => {
    expect(editByHandHref(FORM, cameFrom)).toBe(FORM_PAGE);
  });

  it("never records a build route as an entry point", () => {
    expect(rememberedBuilderReturn(BUILD, "")).toBeUndefined();
    expect(rememberedBuilderReturn("/forms/new/build", "")).toBeUndefined();
    expect(rememberedBuilderReturn("/forms", "?q=a")).toBe("/forms?q=a");
  });
});
