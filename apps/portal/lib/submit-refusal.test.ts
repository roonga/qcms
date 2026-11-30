import { describe, expect, it } from "vitest";

import { cursorForStep, readSubmitRefusal } from "./submit-refusal";
import type { ApiRailStep } from "./server/api";

const rail = (
  entries: readonly (readonly [string, ApiRailStep["state"], number | null])[],
): readonly ApiRailStep[] =>
  entries.map(([stepId, state, cursor]) => ({ stepId, label: stepId, state, cursor }));

const detail = (errors: readonly unknown[]): unknown => ({ errors });

describe("readSubmitRefusal", () => {
  it("is not a refusal when the detail carries no errors", () => {
    for (const details of [undefined, null, {}, { errors: "nope" }, { errors: [] }, 7]) {
      expect(readSubmitRefusal(details).refused).toBe(false);
    }
  });

  it("reads a missing required answer and the step holding it", () => {
    const refusal = readSubmitRefusal(
      detail([{ code: "MISSING_REQUIRED", questionId: "q_dob", stepId: "stp_about" }]),
    );
    expect(refusal).toMatchObject({
      refused: true,
      missing: ["q_dob"],
      invalid: [],
      stepId: "stp_about",
      countRefused: false,
    });
  });

  it("reads an invalid answer with its constraint and the kernel's message", () => {
    const refusal = readSubmitRefusal(
      detail([
        {
          code: "INVALID_ANSWER",
          questionId: "q_dob",
          stepId: "stp_about",
          errors: [{ code: "VALUE_ABOVE_MAX", constraint: "max", message: "Too late" }],
        },
      ]),
    );
    expect(refusal.invalid).toEqual([
      { field: "q_dob", constraint: "max", message: "Too late" },
    ]);
  });

  it("qualifies a field inside a repeating group with its instance", () => {
    const refusal = readSubmitRefusal(
      detail([
        {
          code: "MISSING_REQUIRED",
          questionId: "q_pax_dob",
          instanceId: "ins_p2",
          stepId: "stp_pax",
        },
      ]),
    );
    expect(refusal.missing).toEqual(["ins_p2/q_pax_dob"]);
  });

  it("reads a count refusal as a page-level one with a step but no field", () => {
    const refusal = readSubmitRefusal(
      detail([{ code: "REPEAT_COUNT_OUT_OF_RANGE", groupId: "grp_pax", stepId: "stp_pax" }]),
    );
    expect(refusal).toMatchObject({
      refused: true,
      countRefused: true,
      invalid: [],
      missing: [],
      stepId: "stp_pax",
    });
  });

  it("routes nothing for the two codes that name nothing routable", () => {
    const refusal = readSubmitRefusal(
      detail([
        { code: "FLOW_EVALUATION_FAILED" },
        { code: "UNKNOWN_QUESTION", questionId: "q_gone" },
      ]),
    );
    expect(refusal.refused).toBe(true);
    expect(refusal.stepId).toBeUndefined();
    expect(refusal.invalid).toEqual([]);
    expect(refusal.missing).toEqual([]);
  });

  it("takes the FIRST routable step, the sweep reporting in document order", () => {
    const refusal = readSubmitRefusal(
      detail([
        { code: "MISSING_REQUIRED", questionId: "q_a", stepId: "stp_one" },
        { code: "MISSING_REQUIRED", questionId: "q_b", stepId: "stp_two" },
      ]),
    );
    expect(refusal.stepId).toBe("stp_one");
    expect(refusal.missing).toEqual(["q_a", "q_b"]);
  });

  it("stays total over entries that are not the shape it expects", () => {
    const refusal = readSubmitRefusal(
      detail([
        null,
        "MISSING_REQUIRED",
        { code: "MISSING_REQUIRED" },
        { code: "MISSING_REQUIRED", questionId: "" },
        { code: "INVALID_ANSWER", questionId: "q_a", errors: "nope" },
        { code: "SOMETHING_LATER_ADDED", questionId: "q_b", stepId: "stp_two" },
      ]),
    );
    expect(refusal.refused).toBe(true);
    expect(refusal.missing).toEqual([]);
    expect(refusal.invalid).toEqual([{ field: "q_a" }]);
    // A code this build does not know still carries its step, so the respondent is
    // taken to the field rather than left on a page that says nothing.
    expect(refusal.stepId).toBe("stp_two");
  });
});

describe("cursorForStep", () => {
  const steps = rail([
    ["stp_one", "completed", 0],
    ["stp_two", "current", null],
    ["stp_three", "ahead", null],
    ["stp_hidden", "notNeeded", null],
  ]);

  it("gives the cursor of a completed step", () => {
    expect(cursorForStep(steps, "stp_one")).toBe(0);
  });

  it("gives nothing for the rendered step, which needs no navigation", () => {
    expect(cursorForStep(steps, "stp_two")).toBeUndefined();
  });

  it("gives nothing for a step Continue has not reached, which carries no cursor", () => {
    expect(cursorForStep(steps, "stp_three")).toBeUndefined();
    expect(cursorForStep(steps, "stp_hidden")).toBeUndefined();
  });

  it("gives nothing for an unknown step and for no step at all", () => {
    expect(cursorForStep(steps, "stp_nowhere")).toBeUndefined();
    expect(cursorForStep(steps, undefined)).toBeUndefined();
  });
});
