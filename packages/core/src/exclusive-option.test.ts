import { describe, expect, it } from "vitest";

import {
  authoredMessageKeys,
  exclusiveOptionIdOf,
  parseQuestionDefinition,
  validateAnswer,
  type QuestionDefinition,
} from "./index.js";

const ALPHA = { optionId: "opt_alpha", label: { en: "Alpha" } };
const BETA = { optionId: "opt_beta", label: { en: "Beta" } };
const NONE = { optionId: "opt_none", label: { en: "None of these" }, exclusive: true };

function multiChoice(
  options: readonly unknown[],
  constraints?: Record<string, number>,
): Record<string, unknown> {
  const definition: Record<string, unknown> = {
    type: "multiChoice",
    questionId: "q_cover",
    label: { en: "Which apply?" },
    options,
  };
  if (constraints !== undefined) definition.constraints = constraints;
  return definition;
}

function parsed(value: Record<string, unknown>): QuestionDefinition {
  const result = parseQuestionDefinition(value);
  if (!result.ok) throw new Error(`fixture did not parse: ${JSON.stringify(result.error)}`);
  return result.value;
}

function codesOf(value: Record<string, unknown>): readonly string[] {
  const result = parseQuestionDefinition(value);
  return result.ok ? [] : result.error.map((error) => error.code);
}

describe("parse", () => {
  it("admits one standalone option on a multiChoice and reads its id back", () => {
    const question = parsed(multiChoice([ALPHA, BETA, NONE]));
    expect(exclusiveOptionIdOf(question)).toBe("opt_none");
  });

  it("leaves the marker absent rather than false where none is authored", () => {
    const question = parsed(multiChoice([ALPHA, BETA]));
    expect(exclusiveOptionIdOf(question)).toBeUndefined();
    expect(question.type === "multiChoice" && question.options[0]).not.toHaveProperty("exclusive");
  });

  it("refuses the marker on a singleChoice option", () => {
    expect(
      codesOf({
        type: "singleChoice",
        questionId: "q_cover",
        label: { en: "Which one?" },
        options: [ALPHA, NONE],
      }),
    ).toContain("EXCLUSIVE_OPTION_NOT_ALLOWED");
  });

  it("refuses a second standalone option in one question", () => {
    const codes = codesOf(
      multiChoice([ALPHA, NONE, { optionId: "opt_refused", label: { en: "X" }, exclusive: true }]),
    );
    expect(codes.filter((code) => code === "MULTIPLE_EXCLUSIVE_OPTIONS")).toHaveLength(1);
  });

  it("counts the ordinary options for both bounds once a question has a standalone one", () => {
    expect(codesOf(multiChoice([ALPHA, BETA, NONE], { maxSelected: 3 }))).toContain(
      "MAX_SELECTED_ABOVE_OPTION_COUNT",
    );
    expect(codesOf(multiChoice([ALPHA, BETA, NONE], { minSelected: 3 }))).toContain(
      "MIN_SELECTED_ABOVE_OPTION_COUNT",
    );
    expect(codesOf(multiChoice([ALPHA, BETA, NONE], { minSelected: 2, maxSelected: 2 }))).toEqual(
      [],
    );
  });

  it("says which set a refused bound was counted against", () => {
    const result = parseQuestionDefinition(multiChoice([ALPHA, BETA, NONE], { maxSelected: 3 }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error[0]?.message).toContain("stands alone");
  });

  it("counts every option where no standalone one is authored, maxSelected 0 included", () => {
    expect(codesOf(multiChoice([ALPHA, BETA], { maxSelected: 2 }))).toEqual([]);
    expect(codesOf(multiChoice([ALPHA, BETA], { minSelected: 2 }))).toEqual([]);
    expect(codesOf(multiChoice([ALPHA, BETA], { maxSelected: 0 }))).toEqual([]);
    expect(codesOf(multiChoice([ALPHA, BETA], { maxSelected: 3 }))).toContain(
      "MAX_SELECTED_ABOVE_OPTION_COUNT",
    );
  });

  it("is not tightened: maxSelected 0 still parses beside a standalone option", () => {
    expect(codesOf(multiChoice([ALPHA, BETA, NONE], { maxSelected: 0 }))).toEqual([]);
  });
});

describe("authorable message keys", () => {
  it("offers exclusive only on a question that has such an option", () => {
    expect(authoredMessageKeys(parsed(multiChoice([ALPHA, BETA, NONE])))).toContain("exclusive");
    expect(authoredMessageKeys(parsed(multiChoice([ALPHA, BETA])))).not.toContain("exclusive");
  });
});

describe("validateAnswer", () => {
  const question = parsed(multiChoice([ALPHA, BETA, NONE]));

  it("refuses the standalone option held with any other", () => {
    const result = validateAnswer(question, ["opt_alpha", "opt_none"]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual([
      expect.objectContaining({ code: "EXCLUSIVE_OPTION_COMBINED", constraint: "exclusive" }),
    ]);
  });

  it("names the standalone option in the refusal, so a respondent knows which one", () => {
    const result = validateAnswer(question, ["opt_alpha", "opt_none"]);
    if (result.ok) throw new Error("expected a refusal");
    expect(result.error[0]?.message).toBe('"None of these" has to be selected on its own');
  });

  it("refuses a combination that duplicates reduce to two selections", () => {
    const result = validateAnswer(question, ["opt_none", "opt_alpha", "opt_none"]);
    expect(result.ok).toBe(false);
  });

  it("waives minSelected for the standalone option alone", () => {
    const bounded = parsed(multiChoice([ALPHA, BETA, NONE], { minSelected: 2 }));
    const result = validateAnswer(bounded, ["opt_none"]);
    expect(result).toEqual({ ok: true, value: ["opt_none"] });
  });

  it("waives maxSelected for the standalone option alone, maxSelected 0 included", () => {
    const capped = parsed(multiChoice([ALPHA, BETA, NONE], { maxSelected: 0 }));
    const result = validateAnswer(capped, ["opt_none"]);
    expect(result).toEqual({ ok: true, value: ["opt_none"] });
  });

  // Zero ordinary ticks are within a maximum of 0, so only a negative one can tell the
  // maximum's waiver apart from the arithmetic. Parse admits one (ADR-46: not tightened).
  it("waives a negative maxSelected, which arithmetic alone would refuse", () => {
    const capped = parsed(multiChoice([ALPHA, BETA, NONE], { maxSelected: -1 }));
    const result = validateAnswer(capped, ["opt_none"]);
    expect(result).toEqual({ ok: true, value: ["opt_none"] });
  });

  it("still applies both bounds to a selection of ordinary options", () => {
    const bounded = parsed(multiChoice([ALPHA, BETA, NONE], { minSelected: 2, maxSelected: 2 }));
    const tooFew = validateAnswer(bounded, ["opt_alpha"]);
    expect(tooFew.ok).toBe(false);
    if (!tooFew.ok) expect(tooFew.error[0]?.code).toBe("TOO_FEW_SELECTED");
    expect(validateAnswer(bounded, ["opt_alpha", "opt_beta"]).ok).toBe(true);
  });

  it("counts the ordinary ticks of a combined selection, so the maximum is not exceeded", () => {
    const capped = parsed(multiChoice([ALPHA, BETA, NONE], { maxSelected: 1 }));
    const result = validateAnswer(capped, ["opt_alpha", "opt_none"]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.map((error) => error.code)).toEqual(["EXCLUSIVE_OPTION_COMBINED"]);
  });

  it("counts the ordinary ticks of a combined selection, so one of them is still too few", () => {
    const floored = parsed(multiChoice([ALPHA, BETA, NONE], { minSelected: 2 }));
    const result = validateAnswer(floored, ["opt_alpha", "opt_none"]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.map((error) => error.code)).toEqual([
      "EXCLUSIVE_OPTION_COMBINED",
      "TOO_FEW_SELECTED",
    ]);
  });

  it("leaves a question with no standalone option behaving exactly as before", () => {
    const capped = parsed(multiChoice([ALPHA, BETA], { maxSelected: 0 }));
    const result = validateAnswer(capped, ["opt_alpha"]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error[0]?.code).toBe("TOO_MANY_SELECTED");
  });
});
