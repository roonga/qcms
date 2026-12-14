import { describe, expect, it } from "vitest";

import { normalizeRecoveryCode } from "./recovery-code-entry.js";

describe("a code typed back into the recovery field", () => {
  it("accepts the groups it was shown in", () => {
    expect(normalizeRecoveryCode("ABCD EFGH JKMN")).toBe("ABCDEFGHJKMN");
    expect(normalizeRecoveryCode("ABCD-EFGH-JKMN")).toBe("ABCDEFGHJKMN");
    expect(normalizeRecoveryCode("  abcd efgh jkmn  ")).toBe("ABCDEFGHJKMN");
  });

  it("leaves a code of another length as typed, so an older set still verifies", () => {
    expect(normalizeRecoveryCode("ab3d9-xy7kq")).toBe("ab3d9-xy7kq");
    expect(normalizeRecoveryCode("  ab3d9-xy7kq ")).toBe("ab3d9-xy7kq");
  });

  it("changes nothing about a code already in the issued shape", () => {
    expect(normalizeRecoveryCode("ABCDEFGHJKMN")).toBe("ABCDEFGHJKMN");
  });
});
