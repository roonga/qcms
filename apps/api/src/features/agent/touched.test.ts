import { describe, expect, it } from "vitest";

import { readTouchedElements, touchedElements } from "./touched.js";

const BEFORE = {
  formId: "frm_intake",
  title: { en: "Intake" },
  steps: [
    {
      stepId: "stp_about",
      title: { en: "About you" },
      items: [
        { questionId: "q_name", version: 1 },
        {
          groupId: "grp_people",
          label: { en: "People" },
          instanceLabel: { en: "Person {n}" },
          items: [{ questionId: "q_person", version: 1 }],
          count: { source: "open", min: 0 },
        },
      ],
    },
  ],
  rules: [{ ruleId: "rul_show", when: { op: "answered", questionId: "q_name" }, show: [] }],
};

describe("touchedElements", () => {
  it("records nothing for an unchanged definition, whatever its key order", () => {
    const reordered = { rules: BEFORE.rules, steps: BEFORE.steps, title: BEFORE.title };
    expect(touchedElements(BEFORE, reordered)).toEqual([]);
  });

  it("names each changed, added and removed element by id alone", () => {
    const after = {
      ...BEFORE,
      title: { en: "Intake form" },
      steps: [
        {
          ...BEFORE.steps[0],
          items: [
            { questionId: "q_name", version: 2 },
            { questionId: "q_email", version: 1 },
          ],
        },
      ],
      rules: [],
    };
    expect(touchedElements(BEFORE, after)).toEqual([
      "title",
      "step:stp_about",
      "question:q_name",
      "question:q_person",
      "question:q_email",
      "rule:rul_show",
    ]);
  });

  it("treats a first save, with nothing before it, as touching everything it holds", () => {
    expect(touchedElements(null, BEFORE)).toEqual([
      "title",
      "step:stp_about",
      "question:q_name",
      "question:q_person",
      "rule:rul_show",
    ]);
  });

  it("keeps no string that is not an id, so authored text cannot reach the row", () => {
    const smuggled = {
      steps: [{ stepId: "My secret step title", items: [{ questionId: "Who are you?" }] }],
      rules: [{ ruleId: "rule text" }],
    };
    expect(touchedElements(null, smuggled)).toEqual([]);
  });
});

describe("readTouchedElements", () => {
  it("reads null as a row that recorded no elements", () => {
    expect(readTouchedElements(null)).toBeNull();
  });

  it("reads the stored shape and drops anything else", () => {
    expect(
      readTouchedElements(["title", "step:stp_a", "question:q_a", "rule:rul_a", "other:x", "q_b"]),
    ).toEqual([
      { kind: "title", id: "title" },
      { kind: "step", id: "stp_a" },
      { kind: "question", id: "q_a" },
      { kind: "rule", id: "rul_a" },
    ]);
  });
});
