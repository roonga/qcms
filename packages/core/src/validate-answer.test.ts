import { describe, expect, it } from "vitest";

import {
  parseQuestionDefinition,
  validateAnswer,
  ValidationError,
  type AnswerValue,
  type QuestionDefinition,
  type ValidationConstraint,
  type ValidationContext,
  type ValidationErrorCode,
} from "./index.js";

function makeQuestion(definition: unknown): QuestionDefinition {
  const result = parseQuestionDefinition(definition);
  if (!result.ok) {
    throw new Error(`test question did not parse: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

function question(
  type: string,
  constraints?: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): QuestionDefinition {
  return makeQuestion({
    type,
    questionId: "q_test",
    label: { en: "Test" },
    ...(constraints === undefined ? {} : { constraints }),
    ...extra,
  });
}

const OPTIONS = {
  options: [
    { optionId: "opt_a", label: { en: "A" } },
    { optionId: "opt_b", label: { en: "B" } },
    { optionId: "opt_c", label: { en: "C" } },
  ],
};

function valueOf(definition: QuestionDefinition, value: unknown): AnswerValue {
  const result = validateAnswer(definition, value);
  if (!result.ok) {
    throw new Error(`expected ok, got: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

function errorsOf(
  definition: QuestionDefinition,
  value: unknown,
  context?: ValidationContext,
): readonly ValidationError[] {
  const result = validateAnswer(definition, value, context);
  if (result.ok) {
    throw new Error("expected err, got ok");
  }
  return result.error;
}

function expectErrors(
  errors: readonly ValidationError[],
  expected: readonly [ValidationErrorCode, ValidationConstraint][],
): void {
  expect(errors.map((error) => [error.code, error.constraint])).toEqual(expected);
  for (const error of errors) {
    expect(ValidationError.safeParse(error).success).toBe(true);
  }
}

describe("validateAnswer - shortText", () => {
  const constrained = question("shortText", {
    minLength: 3,
    maxLength: 5,
    pattern: "^[a-z]+$",
  });

  it("accepts a value satisfying every constraint", () => {
    expect(valueOf(constrained, "abcd")).toBe("abcd");
  });

  it("accepts anything string-shaped when unconstrained (required is not checked here)", () => {
    expect(valueOf(question("shortText"), "x")).toBe("x");
  });

  it("keeps whitespace-only text verbatim: blankness is presence, not validity (#128)", () => {
    // `isBlankAnswerValue` is what denies such a value presence.
    expect(valueOf(question("shortText"), " ")).toBe(" ");
    expect(valueOf(question("longText"), "\t\n")).toBe("\t\n");
  });

  it("returns the NFC-normalized canonical value", () => {
    const decomposed = "état";
    expect(valueOf(question("shortText"), decomposed)).toBe("état");
  });

  it("counts length in UTF-16 code units of the NFC form", () => {
    // NFD é is 2 code units, NFC é is 1 - the canonical form is measured.
    const decomposed = "ééé";
    expectErrors(errorsOf(question("shortText", { minLength: 4, pattern: "^.+$" }), decomposed), [
      ["LENGTH_BELOW_MIN", "minLength"],
    ]);
  });

  it("non-string → exactly the encoding error", () => {
    expectErrors(errorsOf(constrained, 42), [["INVALID_TEXT_ANSWER", "encoding"]]);
  });

  it("minLength violated alone → exactly LENGTH_BELOW_MIN", () => {
    expectErrors(errorsOf(constrained, "ab"), [["LENGTH_BELOW_MIN", "minLength"]]);
  });

  it("maxLength violated alone → exactly LENGTH_ABOVE_MAX", () => {
    expectErrors(errorsOf(constrained, "abcdef"), [["LENGTH_ABOVE_MAX", "maxLength"]]);
  });

  it("pattern violated alone → exactly PATTERN_MISMATCH", () => {
    expectErrors(errorsOf(constrained, "abc1"), [["PATTERN_MISMATCH", "pattern"]]);
  });

  it("compound violation → all failed constraints", () => {
    expectErrors(errorsOf(constrained, "A1"), [
      ["LENGTH_BELOW_MIN", "minLength"],
      ["PATTERN_MISMATCH", "pattern"],
    ]);
    expectErrors(errorsOf(constrained, "ABCDEFG"), [
      ["LENGTH_ABOVE_MAX", "maxLength"],
      ["PATTERN_MISMATCH", "pattern"],
    ]);
  });

  it("messages never echo the submitted value", () => {
    const secret = "supersecretvalue1";
    for (const error of errorsOf(constrained, secret)) {
      expect(error.message).not.toContain(secret);
    }
  });

  it("an uncompilable pattern (unreachable via parse) fails closed as PATTERN_MISMATCH", () => {
    // Cast justified: a definition parse would refuse, to exercise the
    // totality contract.
    const broken = {
      ...question("shortText"),
      constraints: { pattern: "(unclosed" },
    } as QuestionDefinition;
    expectErrors(errorsOf(broken, "anything"), [["PATTERN_MISMATCH", "pattern"]]);
  });
});

describe("validateAnswer - longText", () => {
  const constrained = question("longText", { minLength: 4, maxLength: 10 });

  it("accepts within bounds and normalizes to NFC", () => {
    expect(valueOf(constrained, "hello")).toBe("hello");
  });

  it("non-string → exactly the encoding error", () => {
    expectErrors(errorsOf(constrained, ["a"]), [["INVALID_TEXT_ANSWER", "encoding"]]);
  });

  it("maxLength violated alone → exactly LENGTH_ABOVE_MAX", () => {
    expectErrors(errorsOf(constrained, "a".repeat(11)), [["LENGTH_ABOVE_MAX", "maxLength"]]);
  });

  it("minLength violated alone → exactly LENGTH_BELOW_MIN", () => {
    expectErrors(errorsOf(constrained, "ab"), [["LENGTH_BELOW_MIN", "minLength"]]);
  });

  it("counts UTF-16 code units, as the maximum does", () => {
    expect(valueOf(question("longText", { minLength: 4 }), "😀😀")).toBe("😀😀");
    expectErrors(errorsOf(question("longText", { minLength: 5 }), "😀😀"), [
      ["LENGTH_BELOW_MIN", "minLength"],
    ]);
  });
});

describe("validateAnswer - number", () => {
  const constrained = question("number", { min: 0, max: 100, integer: true });

  it("accepts a conforming value", () => {
    expect(valueOf(constrained, 42)).toBe(42);
  });

  it("accepts non-integers when integer is not set", () => {
    expect(valueOf(question("number"), 3.5)).toBe(3.5);
  });

  it("non-number / non-finite → exactly the encoding error", () => {
    expectErrors(errorsOf(constrained, "42"), [["INVALID_NUMBER_ANSWER", "encoding"]]);
    expectErrors(errorsOf(constrained, Number.NaN), [["INVALID_NUMBER_ANSWER", "encoding"]]);
    expectErrors(errorsOf(constrained, Number.POSITIVE_INFINITY), [
      ["INVALID_NUMBER_ANSWER", "encoding"],
    ]);
  });

  it("min violated alone → exactly VALUE_BELOW_MIN", () => {
    expectErrors(errorsOf(constrained, -1), [["VALUE_BELOW_MIN", "min"]]);
  });

  it("max violated alone → exactly VALUE_ABOVE_MAX", () => {
    expectErrors(errorsOf(constrained, 101), [["VALUE_ABOVE_MAX", "max"]]);
  });

  it("integer violated alone → exactly NOT_AN_INTEGER", () => {
    expectErrors(errorsOf(constrained, 41.5), [["NOT_AN_INTEGER", "integer"]]);
  });

  it("compound violation → all failed constraints", () => {
    expectErrors(errorsOf(constrained, -0.5), [
      ["VALUE_BELOW_MIN", "min"],
      ["NOT_AN_INTEGER", "integer"],
    ]);
    expectErrors(errorsOf(constrained, 100.5), [
      ["VALUE_ABOVE_MAX", "max"],
      ["NOT_AN_INTEGER", "integer"],
    ]);
  });

  it("bounds are inclusive", () => {
    expect(valueOf(constrained, 0)).toBe(0);
    expect(valueOf(constrained, 100)).toBe(100);
  });

  describe("a decimal scale", () => {
    const scaled = question("number", { min: 0, max: 1000, decimalPlaces: 2 });

    it("accepts a value on the scale, and one shorter than it, unchanged", () => {
      expect(String(valueOf(scaled, 12.34))).toBe("12.34");
      expect(String(valueOf(scaled, 12.5))).toBe("12.5");
      expect(String(valueOf(scaled, 12))).toBe("12");
    });

    it("off the scale alone → exactly TOO_MANY_DECIMAL_PLACES", () => {
      expectErrors(errorsOf(scaled, 12.345), [["TOO_MANY_DECIMAL_PLACES", "decimalPlaces"]]);
    });

    it("reports the scale beside a failed bound, never instead of it", () => {
      expectErrors(errorsOf(scaled, 1000.001), [
        ["VALUE_ABOVE_MAX", "max"],
        ["TOO_MANY_DECIMAL_PLACES", "decimalPlaces"],
      ]);
    });

    it("leaves an unscaled question admitting any number of places", () => {
      expect(String(valueOf(question("number", { min: 0 }), 12.3456789))).toBe("12.3456789");
    });
  });
});

describe("validateAnswer - date", () => {
  const constrained = question("date", { min: "2000-01-01", max: "2020-12-31" });

  it("accepts a conforming canonical date", () => {
    expect(valueOf(constrained, "2010-06-15")).toBe("2010-06-15");
  });

  it("non-date / non-calendar input → exactly the encoding error", () => {
    expectErrors(errorsOf(constrained, "15/06/2010"), [["INVALID_DATE_ANSWER", "encoding"]]);
    expectErrors(errorsOf(constrained, "2010-02-30"), [["INVALID_DATE_ANSWER", "encoding"]]);
    expectErrors(errorsOf(constrained, 20100615), [["INVALID_DATE_ANSWER", "encoding"]]);
  });

  it("min violated alone → exactly VALUE_BELOW_MIN", () => {
    expectErrors(errorsOf(constrained, "1999-12-31"), [["VALUE_BELOW_MIN", "min"]]);
  });

  it("max violated alone → exactly VALUE_ABOVE_MAX", () => {
    expectErrors(errorsOf(constrained, "2021-01-01"), [["VALUE_ABOVE_MAX", "max"]]);
  });

  it("bounds are inclusive", () => {
    expect(valueOf(constrained, "2000-01-01")).toBe("2000-01-01");
    expect(valueOf(constrained, "2020-12-31")).toBe("2020-12-31");
  });

  it("a literal bound ignores the supplied day entirely", () => {
    const result = validateAnswer(constrained, "2010-06-15", { today: "1900-01-01" });
    expect(result.ok && result.value).toBe("2010-06-15");
  });

  // A date bound is said as calendar order, because quantity wording reads backwards over a
  // bound the author set as an interval before today.
  it("says a date bound as calendar order, where a number says at least and at most", () => {
    expect(errorsOf(constrained, "1999-12-31")[0]?.message).toBe(
      "Answer must be no earlier than 2000-01-01",
    );
    expect(errorsOf(constrained, "2021-01-01")[0]?.message).toBe(
      "Answer must be no later than 2020-12-31",
    );

    const number = makeQuestion({
      questionId: "q_n",
      type: "number",
      label: { en: "N" },
      constraints: { min: 5, max: 9 },
    });
    expect(errorsOf(number, 1)[0]?.message).toBe("Answer must be at least 5");
    expect(errorsOf(number, 20)[0]?.message).toBe("Answer must be at most 9");
  });
});

describe("validateAnswer - date bounds relative to today (ADR-45)", () => {
  const notInTheFuture = question("date", { max: { relativeTo: "today" } });
  const atLeastEighteen = question("date", {
    max: { relativeTo: "today", offset: { unit: "years", amount: -18 } },
  });
  const notBeforeYesterday = question("date", {
    min: { relativeTo: "today", offset: { unit: "days", amount: -1 } },
  });

  it("resolves the bound against the supplied day", () => {
    const result = validateAnswer(notInTheFuture, "2026-12-04", { today: "2026-12-04" });
    expect(result.ok && result.value).toBe("2026-12-04");
    expectErrors(errorsOf(notInTheFuture, "2026-12-05", { today: "2026-12-04" }), [
      ["VALUE_ABOVE_MAX", "max"],
    ]);
  });

  it("moves with the day, which is the whole point: the same answer flips overnight", () => {
    expect(validateAnswer(notInTheFuture, "2026-12-05", { today: "2026-12-05" }).ok).toBe(true);
    expect(validateAnswer(notInTheFuture, "2026-12-05", { today: "2026-12-04" }).ok).toBe(false);
  });

  it("quotes the resolved date in the built-in message, and never the answer", () => {
    const [error] = errorsOf(atLeastEighteen, "2020-01-01", { today: "2026-12-04" });
    expect(error?.message).toContain("2008-12-04");
    expect(error?.message).not.toContain("2020-01-01");
  });

  it.each([
    ["a max", notInTheFuture],
    ["a min", notBeforeYesterday],
  ])("%s relative bound with no day supplied is TODAY_NOT_SUPPLIED", (_label, definition) => {
    expectErrors(errorsOf(definition, "2026-12-04"), [["TODAY_NOT_SUPPLIED", "today"]]);
    expectErrors(errorsOf(definition, "2026-12-04", {}), [["TODAY_NOT_SUPPLIED", "today"]]);
  });

  it("refuses the encoding before it reaches the missing day", () => {
    expectErrors(errorsOf(notInTheFuture, "04/12/2026"), [["INVALID_DATE_ANSWER", "encoding"]]);
  });

  it.each([
    ["not a date at all", "today"],
    ["the wrong field order", "04/12/2026"],
    ["a month that does not exist", "2026-13-01"],
    ["a day the month does not have", "2026-02-30"],
    ["a day with no zero padding", "2026-2-4"],
    ["empty", ""],
  ])(
    "refuses a supplied day that is %s rather than leaving the bound unenforced",
    (_label, today) => {
      // A value past the bound: were the day ignored the answer would be accepted.
      expectErrors(errorsOf(notInTheFuture, "2030-01-01", { today }), [
        ["TODAY_NOT_SUPPLIED", "today"],
      ]);
    },
  );
});

describe("validateAnswer - boolean", () => {
  it("accepts both values", () => {
    expect(valueOf(question("boolean"), true)).toBe(true);
    expect(valueOf(question("boolean"), false)).toBe(false);
  });

  it("non-boolean → exactly the encoding error", () => {
    expectErrors(errorsOf(question("boolean"), "true"), [["INVALID_BOOLEAN_ANSWER", "encoding"]]);
    expectErrors(errorsOf(question("boolean"), 1), [["INVALID_BOOLEAN_ANSWER", "encoding"]]);
  });
});

describe("validateAnswer - singleChoice", () => {
  const choice = question("singleChoice", undefined, OPTIONS);

  it("accepts a declared option", () => {
    expect(valueOf(choice, "opt_b")).toBe("opt_b");
  });

  it("non-optionId-shaped input → exactly the encoding error", () => {
    expectErrors(errorsOf(choice, 7), [["INVALID_SINGLE_CHOICE_ANSWER", "encoding"]]);
    expectErrors(errorsOf(choice, "not-an-option-id"), [
      ["INVALID_SINGLE_CHOICE_ANSWER", "encoding"],
    ]);
  });

  it("a well-formed but undeclared optionId → exactly UNKNOWN_OPTION", () => {
    expectErrors(errorsOf(choice, "opt_zzz"), [["UNKNOWN_OPTION", "options"]]);
  });
});

describe("validateAnswer - multiChoice", () => {
  const choice = question("multiChoice", { minSelected: 1, maxSelected: 2 }, OPTIONS);

  it("accepts a conforming selection, deduplicated preserving order", () => {
    expect(valueOf(choice, ["opt_b", "opt_a", "opt_b"])).toEqual(["opt_b", "opt_a"]);
  });

  it("non-array / non-optionId elements → exactly the encoding error", () => {
    expectErrors(errorsOf(choice, "opt_a"), [["INVALID_MULTI_CHOICE_ANSWER", "encoding"]]);
    expectErrors(errorsOf(choice, [1, 2]), [["INVALID_MULTI_CHOICE_ANSWER", "encoding"]]);
  });

  it("undeclared option → exactly UNKNOWN_OPTION (once, however many)", () => {
    expectErrors(errorsOf(choice, ["opt_x", "opt_y"]), [["UNKNOWN_OPTION", "options"]]);
  });

  it("minSelected violated alone → exactly TOO_FEW_SELECTED", () => {
    const two = question("multiChoice", { minSelected: 2, maxSelected: 3 }, OPTIONS);
    expectErrors(errorsOf(two, ["opt_a"]), [["TOO_FEW_SELECTED", "minSelected"]]);
  });

  it("maxSelected violated alone → exactly TOO_MANY_SELECTED", () => {
    expectErrors(errorsOf(choice, ["opt_a", "opt_b", "opt_c"]), [
      ["TOO_MANY_SELECTED", "maxSelected"],
    ]);
  });

  it("selection counts apply to the deduplicated canonical selection", () => {
    expect(valueOf(choice, ["opt_a", "opt_a", "opt_b"])).toEqual(["opt_a", "opt_b"]);
  });

  it("compound violation → all failed constraints", () => {
    const strict = question("multiChoice", { minSelected: 2, maxSelected: 3 }, OPTIONS);
    expectErrors(errorsOf(strict, ["opt_x"]), [
      ["UNKNOWN_OPTION", "options"],
      ["TOO_FEW_SELECTED", "minSelected"],
    ]);
  });
});

describe("validateAnswer - built-in messages count in words", () => {
  it.each([
    [question("shortText", { minLength: 2 }), "x", "Answer must be at least 2 characters"],
    [question("shortText", { maxLength: 1 }), "xy", "Answer must be at most 1 character"],
    [question("longText", { maxLength: 2 }), "xyz", "Answer must be at most 2 characters"],
    [question("number", { decimalPlaces: 1 }), 1.25, "Answer must have at most 1 decimal place"],
    [question("number", { decimalPlaces: 2 }), 1.255, "Answer must have at most 2 decimal places"],
    [question("multiChoice", { minSelected: 2 }, OPTIONS), ["opt_a"], "Select at least 2 options"],
    [
      question("multiChoice", { maxSelected: 1 }, OPTIONS),
      ["opt_a", "opt_b"],
      "Select at most 1 option",
    ],
  ])("words %#", (definition, value, expected) => {
    expect(errorsOf(definition, value)[0]?.message).toBe(expected);
  });
});

describe("validateAnswer - a stored definition with no constraints member", () => {
  /** Stored JSON is read without a parse, so the schema's prefault never ran on it. */
  function stored(type: string, extra: Record<string, unknown> = {}): QuestionDefinition {
    const definition: unknown = { type, questionId: "q_test", label: { en: "Test" }, ...extra };
    return definition as QuestionDefinition;
  }

  it.each([
    ["shortText", "text", {}],
    ["longText", "text", {}],
    ["number", 12.345, {}],
    ["date", "2026-12-18", {}],
    ["multiChoice", ["opt_a", "opt_b"], OPTIONS],
  ] as const)("validates a %s as unconstrained instead of throwing", (type, value, extra) => {
    expect(validateAnswer(stored(type, extra), value)).toEqual({ ok: true, value });
  });

  it("still refuses the encoding of such a question", () => {
    expectErrors(errorsOf(stored("number"), "12"), [["INVALID_NUMBER_ANSWER", "encoding"]]);
  });
});

describe("validateAnswer - empty text and empty selections (ADR-33)", () => {
  const EMPTY: readonly [ValidationErrorCode, ValidationConstraint][] = [
    ["EMPTY_ANSWER_NOT_ALLOWED", "encoding"],
  ];

  it("refuses an empty string for shortText and longText", () => {
    expectErrors(errorsOf(question("shortText"), ""), EMPTY);
    expectErrors(errorsOf(question("longText"), ""), EMPTY);
  });

  it("refuses an empty selection for multiChoice", () => {
    expectErrors(errorsOf(question("multiChoice", undefined, OPTIONS), []), EMPTY);
  });

  it("refuses regardless of the question's own constraints, and alone", () => {
    expectErrors(errorsOf(question("multiChoice", { minSelected: 1 }, OPTIONS), []), EMPTY);
    expectErrors(errorsOf(question("shortText", { minLength: 3 }), ""), EMPTY);
    expectErrors(errorsOf(question("longText"), ""), EMPTY);
  });

  it("names the retraction spelling and quotes no value (SEC-8)", () => {
    const [error] = errorsOf(question("shortText"), "");
    expect(error?.message).toBe("An empty value is not an answer; send null to clear the answer");
  });

  it("refuses the empty value, never converts it to a retraction", () => {
    expect(validateAnswer(question("shortText"), "").ok).toBe(false);
  });

  it("leaves every other empty-adjacent value alone", () => {
    expect(valueOf(question("number"), 0)).toBe(0);
    expect(valueOf(question("boolean"), false)).toBe(false);
    expect(valueOf(question("shortText"), " ")).toBe(" ");
  });
});

describe("validateAnswer - the parameters a refusal is worded from", () => {
  const paramsOf = (
    definition: QuestionDefinition,
    value: unknown,
    context?: ValidationContext,
  ): unknown[] => errorsOf(definition, value, context).map((error) => error.params);

  it("names a length bound as the limit", () => {
    const text = question("shortText", { minLength: 3, maxLength: 5 });
    expect(paramsOf(text, "ab")).toEqual([{ limit: 3 }]);
    expect(paramsOf(text, "abcdef")).toEqual([{ limit: 5 }]);
  });

  it("names a number bound and a decimal-place scale as the limit", () => {
    expect(paramsOf(question("number", { min: 1.5, max: 10 }), 0)).toEqual([{ limit: 1.5 }]);
    expect(paramsOf(question("number", { min: 1.5, max: 10 }), 11)).toEqual([{ limit: 10 }]);
    expect(paramsOf(question("number", { decimalPlaces: 2 }), 1.234)).toEqual([{ limit: 2 }]);
  });

  it("names a date bound as the resolved day", () => {
    const fixed = question("date", { min: "2026-01-01", max: "2026-12-31" });
    expect(paramsOf(fixed, "2025-12-31")).toEqual([{ day: "2026-01-01" }]);
    expect(paramsOf(fixed, "2027-01-01")).toEqual([{ day: "2026-12-31" }]);
    const relative = question("date", {
      min: { relativeTo: "today", offset: { unit: "days", amount: -1 } },
    });
    const context: ValidationContext = { today: "2026-12-28" };
    expect(paramsOf(relative, "2026-01-01", context)).toEqual([{ day: "2026-12-27" }]);
  });

  it("names a selection count bound as the limit and the standalone option by id", () => {
    const choice = question(
      "multiChoice",
      { minSelected: 2, maxSelected: 2 },
      {
        options: [
          { optionId: "opt_a", label: { en: "A" } },
          { optionId: "opt_b", label: { en: "B" } },
          { optionId: "opt_c", label: { en: "C" } },
          { optionId: "opt_none", label: { en: "None" }, exclusive: true },
        ],
      },
    );
    expect(paramsOf(choice, ["opt_a"])).toEqual([{ limit: 2 }]);
    expect(paramsOf(choice, ["opt_a", "opt_b", "opt_c"])).toEqual([{ limit: 2 }]);
    expect(paramsOf(choice, ["opt_none", "opt_a"])[0]).toEqual({ optionId: "opt_none" });
  });

  it("carries none on a code whose wording needs nothing more", () => {
    expect(paramsOf(question("shortText", { pattern: "^[0-9]+$" }), "x")).toEqual([undefined]);
    expect(paramsOf(question("number", { integer: true }), 1.5)).toEqual([undefined]);
    expect(paramsOf(question("number"), "1")).toEqual([undefined]);
  });
});
