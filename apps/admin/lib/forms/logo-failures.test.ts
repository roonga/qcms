import { describe, expect, it, vi } from "vitest";

import {
  forgetLogoFailures,
  hasLogoFailed,
  logoFailureRevision,
  markLogoFailed,
  subscribeLogoFailures,
} from "./logo-failures";

describe("the page's failed logos", () => {
  it("holds a failure until something may have bound it, then asks once more", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLogoFailures(listener);
    const before = logoFailureRevision();

    forgetLogoFailures();
    expect(logoFailureRevision()).toBe(before);
    expect(listener).not.toHaveBeenCalled();

    markLogoFailed("/forms/frm_a/logos/a");
    expect(hasLogoFailed("/forms/frm_a/logos/a")).toBe(true);
    expect(hasLogoFailed("/forms/frm_a/logos/b")).toBe(false);

    forgetLogoFailures();
    expect(hasLogoFailed("/forms/frm_a/logos/a")).toBe(false);
    expect(logoFailureRevision()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    markLogoFailed("/forms/frm_a/logos/a");
    forgetLogoFailures();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
