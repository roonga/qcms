import { describe, expect, it } from "vitest";

import { groupSetupKey } from "./setup-key.js";

describe("the TOTP setup key on screen", () => {
  it("is grouped in fours without changing a character", () => {
    expect(groupSetupKey("ABCDEFGHIJKLMNOP")).toBe("ABCD EFGH IJKL MNOP");
    expect(groupSetupKey("ABCDEFGHIJKLMNOP").replaceAll(" ", "")).toBe("ABCDEFGHIJKLMNOP");
  });

  it("leaves a trailing partial group whole", () => {
    expect(groupSetupKey("ABCDE")).toBe("ABCD E");
  });

  it("has nothing to group in an empty key", () => {
    expect(groupSetupKey("")).toBe("");
  });
});
