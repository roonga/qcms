import { describe, expect, it } from "vitest";

import { snapshotStepTitle } from "./snapshot-steps.ts";

const DEFINITION = {
  steps: [
    { stepId: "stp_about", title: { en: "About you" } },
    { stepId: "stp_blank", title: { en: "" } },
  ],
};

describe("a published step's title", () => {
  it("reads the title the version froze for that step", () => {
    expect(snapshotStepTitle(DEFINITION, "stp_about")).toBe("About you");
  });

  it("gives nothing for an unknown step, a blank title or an unreadable definition", () => {
    expect(snapshotStepTitle(DEFINITION, "stp_gone")).toBeUndefined();
    expect(snapshotStepTitle(DEFINITION, "stp_blank")).toBeUndefined();
    expect(snapshotStepTitle(undefined, "stp_about")).toBeUndefined();
    expect(snapshotStepTitle({ steps: "nope" }, "stp_about")).toBeUndefined();
  });
});
