import {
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

const ROSTER: RosterMap = new Map([
  [group("grp_vehicles"), [instance("ins_v1"), instance("ins_v2"), instance("ins_v3")]],
]);

const missing = (questionId: string, instanceId?: string): SubmissionError => ({
  code: "MISSING_REQUIRED",
  message: "required",
  questionId: q(questionId),
  ...(instanceId === undefined ? {} : { instanceId: instance(instanceId) }),
});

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
