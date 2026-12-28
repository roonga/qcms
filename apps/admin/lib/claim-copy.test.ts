import { describe, expect, it } from "vitest";

import { claimScreenCopy } from "./claim-copy.js";
import { claimHintFrom } from "./claim-link.js";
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
    expect(messages[copy.title]).toBe("Set up two-step verification again");
    expect(messages[copy.intro]).toContain("password you already have");
  });

  it("leaves a new account on the screen's own copy", () => {
    const copy = claimScreenCopy({ purpose: "account-created", passwordUse: "set" });
    expect(copy.title).toBe("claim.title");
  });

  // A link only ever carries "verify" for a reset, so the other purposes paired with it
  // describe no link this deployment mints.
  it.each(["account-created", "reactivated"])(
    "reads %s carrying verify as no hint, rather than drawing two states at once",
    (purpose) => {
      expect(claimHintFrom(purpose, "verify")).toBeUndefined();
      expect(claimScreenCopy(claimHintFrom(purpose, "verify")).title).toBe("claim.title");
    },
  );

  it("keeps the pairs a link does carry", () => {
    expect(claimHintFrom("reset", "verify")).toEqual({
      purpose: "reset",
      passwordUse: "verify",
    });
    expect(claimHintFrom("reactivated", "set")).toEqual({
      purpose: "reactivated",
      passwordUse: "set",
    });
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
