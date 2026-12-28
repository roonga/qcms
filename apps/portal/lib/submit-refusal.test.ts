import { describe, expect, it } from "vitest";

import { readSubmitRefusal, refusalTarget, renderedViewOffset } from "./submit-refusal";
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

  it("reads an invalid answer with its constraint, code and parameters, not the kernel's prose", () => {
    const refusal = readSubmitRefusal(
      detail([
        {
          code: "INVALID_ANSWER",
          questionId: "q_dob",
          stepId: "stp_about",
          errors: [
            {
              code: "VALUE_ABOVE_MAX",
              constraint: "max",
              message: "Too late",
              params: { day: "2026-12-31" },
            },
          ],
        },
      ]),
    );
    expect(refusal.invalid).toEqual([
      { field: "q_dob", constraint: "max", code: "VALUE_ABOVE_MAX", params: { day: "2026-12-31" } },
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
      countGroupId: "grp_pax",
    });
  });

  it("keeps the first count refusal's group, and none when the API names none", () => {
    const named = readSubmitRefusal(
      detail([
        { code: "REPEAT_COUNT_OUT_OF_RANGE", groupId: "grp_pax", stepId: "stp_pax" },
        { code: "REPEAT_COUNT_OUT_OF_RANGE", groupId: "grp_bags", stepId: "stp_bags" },
      ]),
    );
    expect(named.countGroupId).toBe("grp_pax");
    const unnamed = readSubmitRefusal(detail([{ code: "REPEAT_COUNT_OUT_OF_RANGE" }]));
    expect(unnamed.countRefused).toBe(true);
    expect(unnamed).not.toHaveProperty("countGroupId");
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

  it("reads a refused comparison, with the instance when it names one", () => {
    const refusal = readSubmitRefusal(
      detail([
        {
          code: "COMPARISON_FAILED",
          comparisonId: "cmp_end_after_start",
          leftQuestionId: "q_end",
          rightQuestionId: "q_start",
          stepId: "stp_dates",
        },
        {
          code: "COMPARISON_FAILED",
          comparisonId: "cmp_within_budget",
          leftQuestionId: "q_spend",
          rightQuestionId: "q_budget",
          instanceId: "ins_t2",
          stepId: "stp_trips",
        },
      ]),
    );
    expect(refusal.comparisons).toEqual([
      { comparisonId: "cmp_end_after_start" },
      { comparisonId: "cmp_within_budget", instanceId: "ins_t2" },
    ]);
    expect(refusal.stepId).toBe("stp_dates");
    expect(refusal.missing).toEqual([]);
  });

  it("drops a malformed comparison entry rather than throwing on it", () => {
    const refusal = readSubmitRefusal(
      detail([
        { code: "COMPARISON_FAILED" },
        { code: "COMPARISON_FAILED", comparisonId: "" },
        { code: "COMPARISON_FAILED", comparisonId: 7 },
        { code: "COMPARISON_FAILED", comparisonId: "cmp_ok", instanceId: 7 },
        { code: "COMPARISON_FAILED", comparisonId: "cmp_kept", instanceId: "ins_one" },
      ]),
    );
    expect(refusal.refused).toBe(true);
    expect(refusal.comparisons).toEqual([
      { comparisonId: "cmp_ok" },
      { comparisonId: "cmp_kept", instanceId: "ins_one" },
    ]);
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

  // The rendered page is `stp_two`'s second view, so that step's first view is cursor 2.
  const here = { cursor: 3, viewOffset: 1 };
  // An unpaginated page: the rendered view IS its step's first view.
  const plain = { cursor: 1, viewOffset: 0 };

  it("gives the cursor of a completed step", () => {
    expect(refusalTarget(steps, { stepId: "stp_one" }, here)).toEqual({ kind: "view", cursor: 0 });
  });

  it("adds the view offset, a completed step's cursor being its FIRST view", () => {
    expect(refusalTarget(steps, { stepId: "stp_one", viewOffset: 2 }, here)).toEqual({
      kind: "view",
      cursor: 2,
    });
  });

  it("re-reads the rendered view, which carries no cursor by design", () => {
    expect(refusalTarget(steps, { stepId: "stp_two" }, plain)).toEqual({ kind: "current" });
    expect(refusalTarget(steps, { stepId: "stp_two", viewOffset: 1 }, here)).toEqual({
      kind: "current",
    });
  });

  it("falls back to the first incomplete view for a step Continue has not reached", () => {
    expect(refusalTarget(steps, { stepId: "stp_three" }, here)).toEqual({ kind: "default" });
    expect(refusalTarget(steps, { stepId: "stp_hidden" }, here)).toEqual({ kind: "default" });
  });

  it("moves nobody for a refusal naming no step, or one the rail does not hold", () => {
    // `UNKNOWN_QUESTION` and `FLOW_EVALUATION_FAILED` name no step, and a cursor-less
    // read of a flow with nothing left serves no view, so the whole-form refusal stands
    // where it is rather than taking the respondent past the end of the form.
    expect(refusalTarget(steps, {}, here)).toEqual({ kind: "current" });
    expect(refusalTarget(steps, { stepId: "stp_nowhere" }, here)).toEqual({ kind: "current" });
    expect(refusalTarget(steps, { stepId: "stp_nowhere", viewOffset: 2 }, here)).toEqual({
      kind: "current",
    });
  });

  it("names an EARLIER view of the rendered step, counted back from where we stand", () => {
    expect(refusalTarget(steps, { stepId: "stp_two", viewOffset: 0 }, here)).toEqual({
      kind: "view",
      cursor: 2,
    });
  });

  it("names a LATER view of the rendered step", () => {
    expect(refusalTarget(steps, { stepId: "stp_two", viewOffset: 3 }, here)).toEqual({
      kind: "view",
      cursor: 5,
    });
  });

  it("stays on the rendered view for a refusal naming the step and no view", () => {
    // A count refusal, or a question the paginating group does not hold, names the step
    // alone: moving off the page the respondent is reading would say nothing there.
    expect(refusalTarget(steps, { stepId: "stp_two" }, here)).toEqual({ kind: "current" });
  });
});

describe("renderedViewOffset", () => {
  const rosters = [
    { groupId: "grp_other", instances: ["ins_x", "ins_y"] },
    { groupId: "grp_pax", instances: ["ins_1", "ins_2", "ins_3"] },
  ];

  it("is the instance's place in its own roster", () => {
    expect(renderedViewOffset({ groupId: "grp_pax", instanceId: "ins_3" }, rosters)).toBe(2);
    expect(renderedViewOffset({ groupId: "grp_pax", instanceId: "ins_1" }, rosters)).toBe(0);
  });

  it("is zero for a page no group paginates", () => {
    expect(renderedViewOffset({ groupId: null, instanceId: null }, rosters)).toBe(0);
  });

  it("is zero for a group or instance the roster does not name", () => {
    expect(renderedViewOffset({ groupId: "grp_gone", instanceId: "ins_1" }, rosters)).toBe(0);
    expect(renderedViewOffset({ groupId: "grp_pax", instanceId: "ins_gone" }, rosters)).toBe(0);
  });
});
