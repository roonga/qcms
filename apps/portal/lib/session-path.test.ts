import { describe, expect, it } from "vitest";

import { sessionPath } from "./session-path";

describe("sessionPath", () => {
  it("is the session's own page on prod's unprefixed address", () => {
    expect(sessionPath("/s/ses_abc")).toBe("/s/ses_abc");
  });

  it("keeps the environment prefix", () => {
    expect(sessionPath("/test/s/ses_abc", "/test")).toBe("/test/s/ses_abc");
  });

  it("drops anything under the session", () => {
    expect(sessionPath("/test/s/ses_abc/step", "/test")).toBe("/test/s/ses_abc");
  });

  // The rewrite the environment is served behind: the router's path has no prefix in it.
  it("puts the environment's prefix back when the router's path lacks it", () => {
    expect(sessionPath("/s/ses_abc", "/test")).toBe("/test/s/ses_abc");
  });

  it("falls back to the path itself when there is no session in it", () => {
    expect(sessionPath("/done", "/test")).toBe("/test/done");
  });

  it("adds nothing on prod, where there is no prefix", () => {
    expect(sessionPath("/s/ses_abc", "")).toBe("/s/ses_abc");
  });
});
