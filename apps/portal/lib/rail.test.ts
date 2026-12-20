import { describe, expect, it } from "vitest";

import { appearanceCookie } from "./appearance.js";
import { RAIL_COOKIE, isRailSetting, parseRailSetting, railCookie } from "./rail.js";

describe("the rail's collapse setting", () => {
  it("reads only `hidden` as collapsed, so no cookie and a stray one both show the rail", () => {
    expect(parseRailSetting("hidden")).toBe("hidden");
    expect(parseRailSetting("shown")).toBe("shown");
    expect(parseRailSetting(undefined)).toBe("shown");
    expect(parseRailSetting("collapsed")).toBe("shown");
  });

  it("accepts exactly the two keywords from a post", () => {
    expect(isRailSetting("hidden")).toBe(true);
    expect(isRailSetting("shown")).toBe(true);
    expect(isRailSetting("hidden; Path=/x")).toBe(false);
    expect(isRailSetting(undefined)).toBe(false);
  });

  it("writes the same attributes as an appearance cookie", () => {
    for (const secure of [false, true]) {
      expect(railCookie("hidden", secure)).toBe(appearanceCookie(RAIL_COOKIE, "hidden", secure));
    }
    expect(railCookie("shown", true)).toMatch(
      /^qcms-rail=shown; Path=\/; Max-Age=\d+; SameSite=Lax; Secure$/,
    );
  });
});
