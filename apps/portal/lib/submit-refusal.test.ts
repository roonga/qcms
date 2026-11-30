import { describe, expect, it } from "vitest";

import { readSubmitRefusal, refusalTarget } from "./submit-refusal";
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
    expect(refusal.invalid).toEqual([{ field: "q_dob", constraint: "max", message: "Too late" }]);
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

describe("readSubmitRefusal view offset", () => {
  it("reads the view offset beside the step it belongs to", () => {
    const refusal = readSubmitRefusal(
      detail([
        {
          code: "MISSING_REQUIRED",
          questionId: "q_plate",
          instanceId: "ins_v2",
          stepId: "stp_vehicles",
          viewOffset: 1,
        },
      ]),
    );
    expect(refusal.stepId).toBe("stp_vehicles");
    expect(refusal.viewOffset).toBe(1);
  });

  it("takes the offset from the SAME entry the step came from", () => {
    const refusal = readSubmitRefusal(
      detail([
        { code: "MISSING_REQUIRED", questionId: "q_a", stepId: "stp_one" },
        { code: "MISSING_REQUIRED", questionId: "q_b", stepId: "stp_two", viewOffset: 2 },
      ]),
    );
    // The first routable entry has no offset, so none is carried: taking the second
    // entry's offset would land the respondent two views past the wrong step.
    expect(refusal.stepId).toBe("stp_one");
    expect(refusal.viewOffset).toBeUndefined();
  });

  it("ignores an offset that is not a whole count", () => {
    for (const viewOffset of ["1", -1, 1.5, null, {}]) {
      const refusal = readSubmitRefusal(
        detail([{ code: "MISSING_REQUIRED", questionId: "q_a", stepId: "stp_one", viewOffset }]),
      );
      expect(refusal.viewOffset).toBeUndefined();
    }
  });
});

describe("refusalTarget", () => {
  const steps = rail([
    ["stp_one", "completed", 0],
    ["stp_two", "current", null],
    ["stp_three", "ahead", null],
    ["stp_hidden", "notNeeded", null],
  ]);

  it("gives the cursor of a completed step", () => {
    expect(refusalTarget(steps, { stepId: "stp_one" })).toEqual({ kind: "view", cursor: 0 });
  });

  it("adds the view offset, a completed step's cursor being its FIRST view", () => {
    expect(refusalTarget(steps, { stepId: "stp_one", viewOffset: 2 })).toEqual({
      kind: "view",
      cursor: 2,
    });
  });

  it("re-reads the rendered step, which carries no cursor by design", () => {
    expect(refusalTarget(steps, { stepId: "stp_two" })).toEqual({ kind: "current" });
  });

  it("falls back to the first incomplete view for a step Continue has not reached", () => {
    expect(refusalTarget(steps, { stepId: "stp_three" })).toEqual({ kind: "default" });
    expect(refusalTarget(steps, { stepId: "stp_hidden" })).toEqual({ kind: "default" });
  });

  it("falls back for an unknown step and for a refusal naming none", () => {
    expect(refusalTarget(steps, { stepId: "stp_nowhere" })).toEqual({ kind: "default" });
    expect(refusalTarget(steps, {})).toEqual({ kind: "default" });
  });

  it("ignores an offset on the rendered step, which has no cursor to add it to", () => {
    expect(refusalTarget(steps, { stepId: "stp_two", viewOffset: 3 })).toEqual({ kind: "current" });
  });
});
