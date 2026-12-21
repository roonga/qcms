import {
  ComparisonId,
  documentOrder,
  GroupId,
  InstanceId,
  parseFormDefinition,
  QuestionId,
  type FormDefinition,
  type RosterMap,
  type SubmissionError,
} from "@roonga/qcms-core";
import { describe, expect, it } from "vitest";

import { stepOfRefusal, viewOffsetOfRefusal } from "./handler.js";

/**
 * Where a Submit refusal points the portal. The routing unit is a VIEW, not a step: a
 * completed step's rail cursor is its first view, so an instance of a paginated group
 * needs its offset or the respondent lands where the field is not rendered.
 */

const q = (id: string): QuestionId => QuestionId.parse(id);
const group = (id: string): GroupId => GroupId.parse(id);
const instance = (id: string): InstanceId => InstanceId.parse(id);

function definitionWith(presentation: "stacked" | "perInstanceStep" | "table"): FormDefinition {
  const parsed = parseFormDefinition({
    formId: "frm_routing",
    defaultLocale: "en",
    title: { en: "Routing" },
    steps: [
      {
        stepId: "stp_plain",
        title: { en: "Plain" },
        items: [{ questionId: "q_plain", version: 1 }],
      },
      {
        stepId: "stp_group",
        title: { en: "Group" },
        items: [
          {
            groupId: "grp_vehicles",
            label: { en: "Vehicles" },
            instanceLabel: { en: "Vehicle {n}" },
            presentation,
            count: { source: "open", min: 1, max: 3 },
            items: [{ questionId: "q_member", version: 1 }],
          },
        ],
      },
    ],
    rules: [],
  });
  if (!parsed.ok) throw new Error(`fixture did not parse: ${JSON.stringify(parsed.error)}`);
  return parsed.value;
}

/** One step, two `perInstanceStep` groups: only the first of them paginates it. */
function definitionWithTwoPaginators(): FormDefinition {
  const repeat = (groupId: string, questionId: string): unknown => ({
    groupId,
    label: { en: groupId },
    instanceLabel: { en: "Item {n}" },
    presentation: "perInstanceStep",
    count: { source: "open", min: 1, max: 3 },
    items: [{ questionId, version: 1 }],
  });
  const parsed = parseFormDefinition({
    formId: "frm_two_paginators",
    defaultLocale: "en",
    title: { en: "Two" },
    steps: [
      {
        stepId: "stp_both",
        title: { en: "Both" },
        items: [repeat("grp_first", "q_first"), repeat("grp_second", "q_second")],
      },
    ],
    rules: [],
  });
  if (!parsed.ok) throw new Error(`fixture did not parse: ${JSON.stringify(parsed.error)}`);
  return parsed.value;
}

const ROSTER: RosterMap = new Map([
  [group("grp_vehicles"), [instance("ins_v1"), instance("ins_v2"), instance("ins_v3")]],
]);

const TWO_ROSTER: RosterMap = new Map([
  [group("grp_first"), [instance("ins_f1"), instance("ins_f2"), instance("ins_f3")]],
  [group("grp_second"), [instance("ins_s1"), instance("ins_s2"), instance("ins_s3")]],
]);

const missing = (questionId: string, instanceId?: string): SubmissionError => ({
  code: "MISSING_REQUIRED",
  message: "required",
  questionId: q(questionId),
  ...(instanceId === undefined ? {} : { instanceId: instance(instanceId) }),
});

/** Two steps, each holding a pair, so a later side can sit on either of them. */
function definitionWithPairs(): FormDefinition {
  const parsed = parseFormDefinition({
    formId: "frm_pairs",
    defaultLocale: "en",
    title: { en: "Pairs" },
    steps: [
      {
        stepId: "stp_dates",
        title: { en: "Dates" },
        items: [
          { questionId: "q_start", version: 1 },
          { questionId: "q_end", version: 1 },
        ],
      },
      {
        stepId: "stp_trips",
        title: { en: "Trips" },
        items: [
          {
            groupId: "grp_trips",
            label: { en: "Trips" },
            instanceLabel: { en: "Trip {n}" },
            presentation: "perInstanceStep",
            count: { source: "open", min: 1, max: 3 },
            items: [
              { questionId: "q_from", version: 1 },
              { questionId: "q_to", version: 1 },
            ],
          },
        ],
      },
    ],
    rules: [],
  });
  if (!parsed.ok) throw new Error(`fixture did not parse: ${JSON.stringify(parsed.error)}`);
  return parsed.value;
}

const comparisonFailed = (left: string, right: string, instanceId?: string): SubmissionError => ({
  code: "COMPARISON_FAILED",
  message: "does not hold",
  comparisonId: ComparisonId.parse("cmp_pair"),
  leftQuestionId: q(left),
  rightQuestionId: q(right),
  ...(instanceId === undefined ? {} : { instanceId: instance(instanceId) }),
});

const TRIP_ROSTER: RosterMap = new Map([
  [group("grp_trips"), [instance("ins_t1"), instance("ins_t2"), instance("ins_t3")]],
]);

describe("stepOfRefusal", () => {
  const definition = definitionWith("perInstanceStep");
  const positions = documentOrder(definition);

  it("names the step holding a question outside every group", () => {
    expect(stepOfRefusal(positions, missing("q_plain"))).toBe("stp_plain");
  });

  it("names the step holding a question INSIDE a group", () => {
    expect(stepOfRefusal(positions, missing("q_member", "ins_v2"))).toBe("stp_group");
  });

  it("names the step holding the group for a count refusal", () => {
    expect(
      stepOfRefusal(positions, {
        code: "REPEAT_COUNT_OUT_OF_RANGE",
        message: "count",
        groupId: group("grp_vehicles"),
        count: 0,
      }),
    ).toBe("stp_group");
  });

  it("names the step of an invalid in-group answer too", () => {
    expect(
      stepOfRefusal(positions, {
        code: "INVALID_ANSWER",
        message: "invalid",
        questionId: q("q_member"),
        instanceId: instance("ins_v3"),
        errors: [{ code: "LENGTH_BELOW_MIN", constraint: "minLength", message: "too short" }],
      }),
    ).toBe("stp_group");
  });

  it("names nothing for a group the form does not pin", () => {
    expect(
      stepOfRefusal(positions, {
        code: "REPEAT_COUNT_OUT_OF_RANGE",
        message: "count",
        groupId: group("grp_gone"),
        count: 0,
      }),
    ).toBeUndefined();
  });

  it("names the later side's step for a comparison, whichever side that is", () => {
    const pairs = definitionWithPairs();
    const order = documentOrder(pairs);
    // `q_to` is later than `q_start` either way round, so a reading that took the
    // left side would send a respondent to the dates step in the second case.
    expect(stepOfRefusal(order, comparisonFailed("q_to", "q_start"))).toBe("stp_trips");
    expect(stepOfRefusal(order, comparisonFailed("q_start", "q_to"))).toBe("stp_trips");
    expect(stepOfRefusal(order, comparisonFailed("q_start", "q_end"))).toBe("stp_dates");
    expect(stepOfRefusal(order, comparisonFailed("q_end", "q_start"))).toBe("stp_dates");
  });

  it("names nothing for a comparison reading a question the form does not pin", () => {
    const order = documentOrder(definitionWithPairs());
    expect(stepOfRefusal(order, comparisonFailed("q_start", "q_gone"))).toBeUndefined();
  });

  it("names nothing for the two codes that name nothing routable", () => {
    expect(
      stepOfRefusal(positions, {
        code: "UNKNOWN_QUESTION",
        message: "drift",
        questionId: q("q_gone"),
      }),
    ).toBeUndefined();
    expect(
      stepOfRefusal(positions, {
        code: "FLOW_EVALUATION_FAILED",
        message: "failed",
        cause: { code: "UNRESOLVED_QUESTION_PIN", message: "pin" },
      }),
    ).toBeUndefined();
  });
});

describe("viewOffsetOfRefusal", () => {
  it("gives the instance's position in the roster for a paginated group", () => {
    const definition = definitionWith("perInstanceStep");
    expect(viewOffsetOfRefusal(definition, ROSTER, missing("q_member", "ins_v1"))).toBe(0);
    expect(viewOffsetOfRefusal(definition, ROSTER, missing("q_member", "ins_v2"))).toBe(1);
    expect(viewOffsetOfRefusal(definition, ROSTER, missing("q_member", "ins_v3"))).toBe(2);
  });

  it("gives nothing for a presentation whose instances share one view", () => {
    for (const presentation of ["stacked", "table"] as const) {
      const definition = definitionWith(presentation);
      expect(
        viewOffsetOfRefusal(definition, ROSTER, missing("q_member", "ins_v2")),
      ).toBeUndefined();
    }
  });

  it("gives nothing for a question outside every group", () => {
    const definition = definitionWith("perInstanceStep");
    expect(viewOffsetOfRefusal(definition, ROSTER, missing("q_plain"))).toBeUndefined();
  });

  it("offsets only the group that paginates the step, not a second one beside it", () => {
    const definition = definitionWithTwoPaginators();
    expect(viewOffsetOfRefusal(definition, TWO_ROSTER, missing("q_first", "ins_f3"))).toBe(2);
    // The step has three views, one per `grp_first` instance, so an offset of 2 taken
    // from `grp_second`'s roster would have named `grp_first`'s third instance.
    expect(
      viewOffsetOfRefusal(definition, TWO_ROSTER, missing("q_second", "ins_s3")),
    ).toBeUndefined();
  });

  it("gives the instance's position for a comparison inside a paginated group", () => {
    const pairs = definitionWithPairs();
    expect(
      viewOffsetOfRefusal(pairs, TRIP_ROSTER, comparisonFailed("q_from", "q_to", "ins_t2")),
    ).toBe(1);
    expect(
      viewOffsetOfRefusal(pairs, TRIP_ROSTER, comparisonFailed("q_to", "q_from", "ins_t3")),
    ).toBe(2);
  });

  it("gives nothing for a comparison outside every group, instance or not", () => {
    const pairs = definitionWithPairs();
    expect(
      viewOffsetOfRefusal(pairs, TRIP_ROSTER, comparisonFailed("q_start", "q_end")),
    ).toBeUndefined();
    expect(
      viewOffsetOfRefusal(pairs, TRIP_ROSTER, comparisonFailed("q_start", "q_end", "ins_t2")),
    ).toBeUndefined();
  });

  it("gives nothing for a refusal naming no instance", () => {
    const definition = definitionWith("perInstanceStep");
    expect(viewOffsetOfRefusal(definition, ROSTER, missing("q_member"))).toBeUndefined();
  });

  it("gives nothing for an instance the live roster does not list", () => {
    const definition = definitionWith("perInstanceStep");
    expect(
      viewOffsetOfRefusal(definition, ROSTER, missing("q_member", "ins_removed")),
    ).toBeUndefined();
    expect(
      viewOffsetOfRefusal(definition, new Map(), missing("q_member", "ins_v2")),
    ).toBeUndefined();
  });

  it("gives nothing for a count refusal, which names no instance", () => {
    const definition = definitionWith("perInstanceStep");
    expect(
      viewOffsetOfRefusal(definition, ROSTER, {
        code: "REPEAT_COUNT_OUT_OF_RANGE",
        message: "count",
        groupId: group("grp_vehicles"),
        count: 0,
      }),
    ).toBeUndefined();
  });
});
