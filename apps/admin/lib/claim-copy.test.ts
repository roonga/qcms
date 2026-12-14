import { describe, expect, it } from "vitest";

import { claimScreenCopy } from "./claim-copy.js";
import { messages } from "./i18n/en.js";

describe("the four states of the claim screen (issues 1319, 1372)", () => {
  it("heads a reactivation with setting the sign-in up again", () => {
    const copy = claimScreenCopy({ purpose: "reactivated", passwordUse: "set" });
    expect(messages[copy.title]).toBe("Set up your sign-in again");
  });

  it("heads a password reset with the new password, and asks for nothing else", () => {
    const copy = claimScreenCopy({ purpose: "reset", passwordUse: "set" });
    expect(messages[copy.title]).toBe("Set a new password");
  });

  it("heads a factor-only reset with the factor, because the password is kept", () => {
    const copy = claimScreenCopy({ purpose: "reset", passwordUse: "verify" });
    expect(messages[copy.title]).toBe("Set up your second factor again");
    expect(messages[copy.intro]).toContain("password you already have");
  });

  it("leaves a new account on the screen's own copy", () => {
    const copy = claimScreenCopy({ purpose: "account-created", passwordUse: "set" });
    expect(copy.title).toBe("claim.title");
  });

  it("gives every state copy that exists and differs from the others", () => {
    const states = [
      { purpose: "account-created", passwordUse: "set" },
      { purpose: "reactivated", passwordUse: "set" },
      { purpose: "reset", passwordUse: "set" },
      { purpose: "reset", passwordUse: "verify" },
    ] as const;
    const titles = states.map((state) => messages[claimScreenCopy(state).title]);
    expect(new Set(titles).size).toBe(states.length);
    for (const state of states) {
      expect(messages[claimScreenCopy(state).intro], state.purpose).toBeTruthy();
    }
  });
});
