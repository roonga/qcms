import { describe, expect, it } from "vitest";

import {
  authoredMessageKeys,
  exclusiveOptionIndex,
  forWire,
  relabelOption,
  setExclusiveOption,
} from "./definition";

import type { ChoiceOptionView, QuestionDefinitionView } from "./types";

const OPTIONS: readonly ChoiceOptionView[] = [
  { optionId: "opt_a", label: { en: "A" } },
  { optionId: "opt_b", label: { en: "B" } },
  { optionId: "opt_c", label: { en: "C" } },
];

function question(options: readonly ChoiceOptionView[]): QuestionDefinitionView {
  return {
    questionId: "q_cover",
    type: "multiChoice",
    label: { en: "Which apply?" },
    options,
    constraints: {},
  };
}

describe("setExclusiveOption", () => {
  it("marks the option and moves it last by default", () => {
    const next = setExclusiveOption(OPTIONS, 0, true);
    expect(next.map((option) => option.optionId)).toEqual(["opt_b", "opt_c", "opt_a"]);
    expect(next[2]?.exclusive).toBe(true);
  });

  it("keeps only one standalone option per question", () => {
    const first = setExclusiveOption(OPTIONS, 0, true);
    const second = setExclusiveOption(first, 0, true);
    expect(second.filter((option) => option.exclusive === true)).toHaveLength(1);
    expect(second.find((option) => option.exclusive === true)?.optionId).toBe("opt_b");
  });

  it("clears the marker without moving anything", () => {
    const marked = setExclusiveOption(OPTIONS, 1, true);
    const cleared = setExclusiveOption(marked, 2, false);
    expect(cleared.map((option) => option.optionId)).toEqual(["opt_a", "opt_c", "opt_b"]);
    expect(cleared.some((option) => option.exclusive === true)).toBe(false);
  });

  it("leaves an out-of-range index alone", () => {
    expect(setExclusiveOption(OPTIONS, 9, true)).toBe(OPTIONS);
  });

  it("survives a relabel, the marker travelling with the option", () => {
    const marked = setExclusiveOption(OPTIONS, 0, true);
    const relabelled = relabelOption(marked, 2, "None of these");
    expect(relabelled[2]).toEqual({
      optionId: "opt_a",
      label: { en: "None of these" },
      exclusive: true,
    });
  });
});

describe("exclusiveOptionIndex", () => {
  it("finds the marked option on a multiChoice and nothing on another type", () => {
    const marked = setExclusiveOption(OPTIONS, 0, true);
    expect(exclusiveOptionIndex(question(marked))).toBe(2);
    expect(exclusiveOptionIndex({ ...question(marked), type: "singleChoice" })).toBe(-1);
    expect(exclusiveOptionIndex(question(OPTIONS))).toBe(-1);
  });
});

describe("authoredMessageKeys", () => {
  it("offers exclusive only where an option stands alone", () => {
    expect(authoredMessageKeys(question(setExclusiveOption(OPTIONS, 0, true)))).toEqual([
      "exclusive",
    ]);
    expect(authoredMessageKeys(question(OPTIONS))).toEqual([]);
  });
});

describe("forWire", () => {
  it("sends the marker as true and omits it everywhere else", () => {
    const wire = forWire(question(setExclusiveOption(OPTIONS, 0, true)));
    expect(wire.options).toEqual([
      { optionId: "opt_b", label: { en: "B" } },
      { optionId: "opt_c", label: { en: "C" } },
      { optionId: "opt_a", label: { en: "A" }, exclusive: true },
    ]);
  });

  it("drops the marker when the question becomes a singleChoice, which the kernel refuses", () => {
    const marked = { ...question(setExclusiveOption(OPTIONS, 0, true)), type: "singleChoice" };
    const wire = forWire(marked as QuestionDefinitionView);
    expect(wire.options?.some((option) => option.exclusive === true)).toBe(false);
  });
});
