import { describe, expect, it } from "vitest";

import { linkErrorKind } from "./link-error";

describe("linkErrorKind", () => {
  it.each([
    ["LINK_EXPIRED", "expired"],
    ["LINK_CONSUMED", "consumed"],
    ["LINK_REVOKED", "revoked"],
    ["LINK_INVALID", "invalid"],
    ["LINK_WRONG_ENVIRONMENT", "invalid"],
    ["FORM_CLOSED", "closed"],
    ["NO_PUBLISHED_VERSION", "closed"],
  ])("forwards the API's verdict for %s", (code, kind) => {
    expect(linkErrorKind(code, 409)).toBe(kind);
  });

  it("gives a required challenge its own kind rather than calling the link invalid", () => {
    expect(linkErrorKind("CHALLENGE_REQUIRED", 403)).toBe("challenge");
  });

  it.each([500, 502, 503, 429, 408])("reports %s as unavailable", (status) => {
    expect(linkErrorKind("internal", status)).toBe("unavailable");
  });

  it("reports a call that never reached the API as unavailable", () => {
    expect(linkErrorKind(undefined)).toBe("unavailable");
  });

  it("keeps an unrecognised client refusal at invalid", () => {
    expect(linkErrorKind("SOMETHING_NEW", 400)).toBe("invalid");
  });
});
