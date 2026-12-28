import type { A2UIStepDocument } from "@roonga/qcms-ui";
import { describe, expect, it } from "vitest";

import { NO_PROBLEMS, stepProblems } from "./preview-validation.ts";
import type { PreviewFlow } from "./types.ts";

const ROOT = {
  type: "Form",
  children: [
    { type: "TextField", props: { name: "q_name", label: "Full name" } },
    {
      type: "TextField",
      props: {
        name: "q_nick",
        label: "Nickname",
        messages: { required: "Give a nickname", maxLength: "Keep it short" },
      },
    },
    { type: "TextField", props: { name: "q_hidden", label: "Hidden one" } },
  ],
} as unknown as A2UIStepDocument["root"];

function flow(over: Partial<PreviewFlow>): PreviewFlow {
  return {
    visibleSteps: ["stp_a"],
    visibleQuestions: ["q_name", "q_nick"],
    complete: false,
    missingRequired: [],
    refused: {},
    rosters: [],
    ...over,
  };
}

function problems(over: Partial<PreviewFlow>) {
  return stepProblems({
    root: ROOT,
    stepId: "stp_a",
    flow: flow(over),
    rosters: {},
    view: undefined,
  });
}

describe("stepProblems", () => {
  it("is empty when nothing is missing or refused", () => {
    expect(problems({})).toBe(NO_PROBLEMS);
  });

  it("names a missing required question in the summary and inline, in the author's words when given", () => {
    const found = problems({ missingRequired: ["q_name", "q_nick"] });
    expect(found.entries.map((entry) => entry.message)).toEqual([
      "Full name needs an answer.",
      "Nickname: Give a nickname",
    ]);
    expect(found.errors).toEqual({
      q_name: "This question needs an answer.",
      q_nick: "Give a nickname",
    });
  });

  it("does not ask a question the rules hide", () => {
    expect(problems({ missingRequired: ["q_hidden"] })).toBe(NO_PROBLEMS);
  });

  it("reports a refused answer once, preferring the author's message, then the catalog's", () => {
    const found = problems({
      missingRequired: ["q_nick"],
      refused: {
        q_nick: { constraint: "maxLength", code: "LENGTH_ABOVE_MAX", params: { limit: 3 } },
        q_name: { constraint: "minLength", code: "LENGTH_BELOW_MIN", params: { limit: 2 } },
      },
    });
    expect(found.errors).toEqual({
      q_nick: "Keep it short",
      q_name: "Answer must be at least 2 characters",
    });
    expect(found.entries.map((entry) => entry.message)).toEqual([
      "Full name: Answer must be at least 2 characters",
      "Nickname: Keep it short",
    ]);
  });

  it("names an instance's questions by their instance label inside a repeating group", () => {
    const root = {
      type: "Form",
      children: [
        {
          type: "RepeatGroup",
          props: { groupId: "grp_pax", label: "Passenger" },
          children: [{ type: "TextField", props: { name: "q_pax_name", label: "Name" } }],
        },
      ],
    } as unknown as A2UIStepDocument["root"];
    const found = stepProblems({
      root,
      stepId: "stp_a",
      flow: flow({
        visibleQuestions: ["ins_p1/q_pax_name"],
        missingRequired: ["ins_p1/q_pax_name"],
      }),
      rosters: { grp_pax: ["ins_p1"] },
      view: undefined,
    });
    expect(found.entries).toHaveLength(1);
    expect(found.entries[0]?.questionId).toBe("ins_p1/q_pax_name");
  });
});
