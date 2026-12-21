import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  AnswerValue,
  COMPARISON_OPERATORS,
  COMPARISON_OPERATOR_TYPES,
  Comparison,
  QUESTION_TYPES,
  isComparison,
  SubmissionErrorCode,
  ValidationErrorCode,
  answerKey,
  compileDraft,
  comparisonHolds,
  comparisonScopeName,
  isComparisonOperatorAllowed,
  parseFormDefinition,
  parseQuestionDefinition,
  prepareSubmission,
  type AnswerKey,
  type AnswerMap,
  type ComparisonOperator,
  type DraftInput,
  type FormDefinition,
  type FrozenSnapshot,
  type GroupId,
  type InstanceId,
  type PublishError,
  type PublishResult,
  type QuestionDefinition,
  type QuestionId,
  type QuestionVersionRecord,
  type RosterMap,
  type SubmissionError,
} from "./index.js";

// Casts justified throughout: known-valid literals matching the branded
// patterns, branded once at the boundary so no assertion needs a Result unwrap.
const asQuestionId = (id: string): QuestionId => id as QuestionId;
const asKey = (key: string): AnswerKey => key as AnswerKey;

const FIXTURES_DIR = fileURLToPath(new URL("../fixtures/", import.meta.url));

function readJson(...segments: string[]): unknown {
  return JSON.parse(readFileSync(path.join(FIXTURES_DIR, ...segments), "utf8"));
}

function question(raw: unknown): QuestionDefinition {
  const parsed = parseQuestionDefinition(raw);
  if (!parsed.ok) {
    throw new Error(`test question did not parse: ${JSON.stringify(parsed.error)}`);
  }
  return parsed.value;
}

function store(
  raws: readonly unknown[],
): Pick<DraftInput, "resolveQuestion" | "publishedQuestionVersions"> {
  const byKey = new Map<string, QuestionVersionRecord>();
  const published = new Map<QuestionId, Set<number>>();
  for (const raw of raws) {
    const definition = question(raw);
    byKey.set(`${definition.questionId}@1`, {
      questionId: definition.questionId,
      version: 1,
      definition,
    });
    published.set(definition.questionId, new Set([1]));
  }
  return {
    resolveQuestion: (questionId, version) => byKey.get(`${questionId}@${String(version)}`),
    publishedQuestionVersions: published,
  };
}

function publish(rawDefinition: unknown, rawQuestions: readonly unknown[]): PublishResult {
  const definition = parseFormDefinition(rawDefinition);
  if (!definition.ok) {
    throw new Error(`test form did not parse: ${JSON.stringify(definition.error)}`);
  }
  return compileDraft({ definition: definition.value, ...store(rawQuestions) });
}

function refusals(
  rawDefinition: unknown,
  rawQuestions: readonly unknown[],
): readonly PublishError[] {
  const result = publish(rawDefinition, rawQuestions);
  if (result.ok) {
    throw new Error("expected a publish refusal, got a snapshot");
  }
  return result.error;
}

function snapshotOf(rawDefinition: unknown, rawQuestions: readonly unknown[]): FrozenSnapshot {
  const result = publish(rawDefinition, rawQuestions);
  if (!result.ok) {
    throw new Error(`test form did not publish: ${JSON.stringify(result.error)}`);
  }
  return result.value.snapshot;
}

const pin = (questionId: string): unknown => ({ questionId, version: 1 });

const dateQuestion = (questionId: string, label: string): unknown => ({
  type: "date",
  questionId,
  label: { en: label },
});

const textQuestion = (questionId: string, label: string): unknown => ({
  type: "shortText",
  questionId,
  label: { en: label },
});

const boolQuestion = (questionId: string, label: string): unknown => ({
  type: "boolean",
  questionId,
  label: { en: label },
});

const numberQuestion = (questionId: string, label: string): unknown => ({
  type: "number",
  questionId,
  label: { en: label },
});

function oneStepForm(items: readonly unknown[], comparisons: readonly unknown[]): unknown {
  return {
    formId: "frm_comparisons",
    defaultLocale: "en",
    title: { en: "Comparisons" },
    steps: [{ stepId: "stp_one", title: { en: "One" }, items }],
    rules: [],
    comparisons,
  };
}

function group(groupId: string, members: readonly string[]): unknown {
  return {
    groupId,
    label: { en: groupId },
    instanceLabel: { en: "Item {n}" },
    items: members.map((member) => pin(member)),
    count: { source: "open", min: 0, max: 5 },
    presentation: "stacked",
  };
}

const comparison = (
  comparisonId: string,
  left: string,
  operator: ComparisonOperator,
  right: string,
  message?: unknown,
): unknown => ({
  comparisonId,
  left,
  operator,
  right,
  ...(message === undefined ? {} : { message }),
});

describe("Comparison (ADR-47)", () => {
  it("reads left operator right, and the message is optional and absent", () => {
    const parsed = Comparison.parse(comparison("cmp_end_after_start", "q_end", "gte", "q_start"));
    expect(parsed.left).toBe("q_end");
    expect(parsed.operator).toBe("gte");
    expect(parsed.right).toBe("q_start");
    expect("message" in parsed).toBe(false);
  });

  it("refuses an id that is not cmp-prefixed", () => {
    expect(
      Comparison.safeParse(comparison("rul_end_after_start", "q_end", "gte", "q_start")).success,
    ).toBe(false);
  });

  it("carries the five operators and nothing else", () => {
    expect([...COMPARISON_OPERATORS]).toEqual(["equals", "lt", "lte", "gt", "gte"]);
    expect(Comparison.safeParse(comparison("cmp_x", "q_a", "in" as never, "q_b")).success).toBe(
      false,
    );
  });

  it("guards a value against the schema", () => {
    expect(isComparison(comparison("cmp_end_after_start", "q_end", "gte", "q_start"))).toBe(true);
    expect(isComparison({ comparisonId: "cmp_end_after_start", left: "q_end" })).toBe(false);
  });

  it("leaves a form that declares none without the key, rather than with an empty array", () => {
    const parsed = parseFormDefinition({
      formId: "frm_comparisons",
      defaultLocale: "en",
      title: { en: "Comparisons" },
      steps: [{ stepId: "stp_one", title: { en: "One" }, items: [pin("q_start")] }],
      rules: [],
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect("comparisons" in parsed.value).toBe(false);
    }
  });
});

describe("comparisonHolds reuses the engine's one comparison semantics", () => {
  const holds = (operator: ComparisonOperator, left: AnswerValue, right: AnswerValue): boolean => {
    const result = comparisonHolds(operator, left, right);
    if (!result.ok) {
      throw new Error(`expected an orderable pair, got ${result.error.code}`);
    }
    return result.value;
  };

  it.each([
    ["equals", 2, 2, true],
    ["equals", 2, 3, false],
    ["equals", "2026-01-01", "2026-01-01", true],
    ["lt", 2, 3, true],
    ["lt", 3, 3, false],
    ["lte", 3, 3, true],
    ["gt", "2026-01-02", "2026-01-01", true],
    ["gt", "2026-01-01", "2026-01-01", false],
    ["gte", "2026-01-01", "2026-01-01", true],
    ["gte", "2026-01-01", "2026-01-02", false],
  ] as const)("%s over %s and %s is %s", (operator, left, right, expected) => {
    expect(holds(operator, left, right)).toBe(expected);
  });

  it.each([
    ["lt", -5, -4, true],
    ["lt", -4, -5, false],
    ["gt", 0, -1, true],
    ["gte", 0, 0, true],
    ["lt", -1, 0, true],
    ["lt", 1.05, 1.1, true],
    ["lte", 1.1, 1.05, false],
    ["equals", 1.1, 1.1, true],
    ["equals", 0, -0, true],
  ] as const)("reads numbers as numbers: %s over %s and %s is %s", (op, left, right, expected) => {
    expect(holds(op, left, right)).toBe(expected);
  });

  it("is exact on text, so a difference of case is a difference", () => {
    expect(holds("equals", "renee@qcms.test", "renee@qcms.test")).toBe(true);
    expect(holds("equals", "renee@qcms.test", "Renee@qcms.test")).toBe(false);
  });

  it("reads the canonical NFC string, so a decomposed spelling equals its precomposed one", () => {
    const decomposed = "renée@qcms.test";
    const precomposed = "renée@qcms.test";
    expect(decomposed).not.toBe(precomposed);
    expect(holds("equals", decomposed, precomposed)).toBe(true);
  });

  it("returns the typed error for a pair the engine cannot order", () => {
    const unorderable = comparisonHolds("gte", true, false);
    expect(unorderable.ok).toBe(false);
    if (!unorderable.ok) {
      expect(unorderable.error.code).toBe("NOT_COMPARABLE");
    }
    const mismatched = comparisonHolds("gt", 1, "2026-01-01");
    expect(mismatched.ok).toBe(false);
    if (!mismatched.ok) {
      expect(mismatched.error.code).toBe("COMPARE_TYPE_MISMATCH");
    }
  });
});

describe("the operators each type admits", () => {
  it("gives the ordered four to number and date, and equals to shortText as well", () => {
    expect(COMPARISON_OPERATOR_TYPES.equals).toEqual(["shortText", "number", "date"]);
    for (const operator of ["lt", "lte", "gt", "gte"] as const) {
      expect(COMPARISON_OPERATOR_TYPES[operator]).toEqual(["number", "date"]);
    }
  });

  it("admits nothing on the other four types", () => {
    const admitting = QUESTION_TYPES.filter((type) =>
      COMPARISON_OPERATORS.some((operator) => isComparisonOperatorAllowed(operator, type)),
    );
    expect([...admitting].sort()).toEqual(["date", "number", "shortText"]);
  });

  it("names a scope the way an author reads it", () => {
    expect(comparisonScopeName("form")).toBe("no repeating group");
    expect(comparisonScopeName("grp_trips" as GroupId)).toBe('group "grp_trips"');
  });
});

describe("publish refuses a comparison it could never judge", () => {
  const dates = [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")];

  it("publishes a well-formed comparison clean", () => {
    const result = publish(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start", { en: "Too early" })],
      ),
      dates,
    );
    expect(result.ok).toBe(true);
  });

  it("refuses a side the form does not pin (COMPARISON_QUESTION_NOT_PINNED)", () => {
    const errors = refusals(
      oneStepForm([pin("q_start")], [comparison("cmp_end_after_start", "q_end", "gte", "q_start")]),
      dates,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("COMPARISON_QUESTION_NOT_PINNED");
    expect(errors[0]?.path).toEqual({
      comparison: "cmp_end_after_start",
      question: "q_end",
    });
  });

  it("says only that a side is unpinned, not what scope a question it lacks is in", () => {
    const errors = refusals(
      oneStepForm(
        [group("grp_trips", ["q_start"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      dates,
    );
    // Scope is read off questions the form does not have, so reporting it here would
    // tell the author to fix a pair that does not exist yet.
    expect(errors.map((error) => error.code)).toEqual(["COMPARISON_QUESTION_NOT_PINNED"]);
  });

  it("refuses two different types (COMPARISON_TYPE_MISMATCH), naming both", () => {
    const errors = refusals(
      oneStepForm(
        [pin("q_start"), pin("q_count")],
        [comparison("cmp_mixed", "q_count", "gte", "q_start")],
      ),
      [dateQuestion("q_start", "Start date"), numberQuestion("q_count", "Count")],
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("COMPARISON_TYPE_MISMATCH");
    expect(errors[0]?.path).toEqual({
      comparison: "cmp_mixed",
      left: "q_count",
      right: "q_start",
      leftType: "number",
      rightType: "date",
    });
  });

  it("refuses a question compared with itself (COMPARISON_SELF_REFERENCE)", () => {
    const errors = refusals(
      oneStepForm([pin("q_start")], [comparison("cmp_itself", "q_start", "gte", "q_start")]),
      dates,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("COMPARISON_SELF_REFERENCE");
    expect(errors[0]?.path).toEqual({ comparison: "cmp_itself", question: "q_start" });
  });

  it.each([
    ["equals", "boolean", [boolQuestion("q_one", "One"), boolQuestion("q_two", "Two")]],
    ["gte", "shortText", [textQuestion("q_one", "One"), textQuestion("q_two", "Two")]],
  ] as const)("refuses %s on %s (COMPARISON_OPERATOR_NOT_ALLOWED)", (operator, type, questions) => {
    const errors = refusals(
      oneStepForm(
        [pin("q_one"), pin("q_two")],
        [comparison("cmp_pair", "q_two", operator, "q_one")],
      ),
      questions,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("COMPARISON_OPERATOR_NOT_ALLOWED");
    expect(errors[0]?.path).toEqual({ comparison: "cmp_pair", operator, type });
  });

  it("admits equals on shortText", () => {
    const result = publish(
      oneStepForm(
        [pin("q_one"), pin("q_two")],
        [comparison("cmp_pair", "q_two", "equals", "q_one")],
      ),
      [textQuestion("q_one", "One"), textQuestion("q_two", "Two")],
    );
    expect(result.ok).toBe(true);
  });

  it("admits a pair inside one repeating group", () => {
    const result = publish(
      oneStepForm(
        [group("grp_trips", ["q_start", "q_end"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      dates,
    );
    expect(result.ok).toBe(true);
  });

  it("refuses one side inside a group and one outside (COMPARISON_SPANS_SCOPES)", () => {
    const errors = refusals(
      oneStepForm(
        [pin("q_start"), group("grp_trips", ["q_end"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      dates,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("COMPARISON_SPANS_SCOPES");
    expect(errors[0]?.path).toEqual({
      comparison: "cmp_end_after_start",
      left: "q_end",
      right: "q_start",
      leftScope: "grp_trips",
      rightScope: "form",
    });
  });

  it("refuses a pair spanning two groups, which has no instance to be checked within", () => {
    const errors = refusals(
      oneStepForm(
        [group("grp_outbound", ["q_start"]), group("grp_return", ["q_end"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      dates,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("COMPARISON_SPANS_SCOPES");
    expect(errors[0]?.path).toMatchObject({
      leftScope: "grp_return",
      rightScope: "grp_outbound",
    });
  });

  it("refuses a duplicate id at parse", () => {
    const parsed = parseFormDefinition(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        [
          comparison("cmp_end_after_start", "q_end", "gte", "q_start"),
          comparison("cmp_end_after_start", "q_end", "gt", "q_start"),
        ],
      ),
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.map((error) => error.code)).toEqual(["DUPLICATE_COMPARISON_ID"]);
      expect(parsed.error[0]?.path).toEqual(["comparisons", 1, "comparisonId"]);
    }
  });

  it("refuses a duplicate id at publish too (DUPLICATE_COMPARISON_ID)", () => {
    const parsed = parseFormDefinition(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
    );
    if (!parsed.ok) {
      throw new Error(`test form did not parse: ${JSON.stringify(parsed.error)}`);
    }
    const only = parsed.value.comparisons?.[0];
    if (only === undefined) {
      throw new Error("test form carries no comparison");
    }
    // Built past the parser, which refuses the duplicate first, so this asserts
    // the publish report stays complete for a definition another path built.
    const definition: FormDefinition = {
      ...parsed.value,
      comparisons: [only, { ...only, operator: "gt" }],
    };
    const result = compileDraft({ definition, ...store(dates) });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toHaveLength(1);
      expect(result.error[0]?.code).toBe("DUPLICATE_COMPARISON_ID");
      expect(result.error[0]?.path).toEqual({ comparison: "cmp_end_after_start" });
    }
  });

  it("reports every refusal of a list rather than only the first", () => {
    const errors = refusals(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        [
          comparison("cmp_itself", "q_start", "gte", "q_start"),
          comparison("cmp_unpinned", "q_gone", "gte", "q_start"),
        ],
      ),
      dates,
    );
    expect(errors.map((error) => error.code)).toEqual([
      "COMPARISON_SELF_REFERENCE",
      "COMPARISON_QUESTION_NOT_PINNED",
    ]);
  });

  it("checks the authored message for the default locale, as every authored text is", () => {
    const missing = refusals(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start", { fr: "Trop tot" })],
      ),
      dates,
    );
    expect(missing.map((error) => error.code)).toEqual(["LOCALE_INCOMPLETE"]);

    const blank = refusals(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start", { en: "   " })],
      ),
      dates,
    );
    expect(blank.map((error) => error.code)).toEqual(["BLANK_LOCALIZED_TEXT"]);
  });

  it("names the side the message is shown against, not the side written first", () => {
    const errors = refusals(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        // Written left-first, so the later side is the RIGHT one here.
        [comparison("cmp_start_before_end", "q_start", "lte", "q_end", { fr: "Trop tot" })],
      ),
      dates,
    );
    expect(errors.map((error) => error.code)).toEqual(["LOCALE_INCOMPLETE"]);
    expect(errors[0]?.path).toMatchObject({ question: "q_end" });
  });
});

// The format is `packages/core/fixtures/README.md`. Self-contained because a
// comparison needs two questions of one type and the canonical question set
// holds exactly one per type.
const SweepExpectation = z.union([
  z.strictObject({
    ok: z.literal(true),
    answers: z.array(
      z.strictObject({
        questionId: z.string(),
        instanceId: z.string().optional(),
        value: AnswerValue,
      }),
    ),
  }),
  z.strictObject({
    ok: z.literal(false),
    errors: z
      .array(
        z.strictObject({
          code: SubmissionErrorCode,
          questionId: z.string().optional(),
          instanceId: z.string().optional(),
          comparisonId: z.string().optional(),
          leftQuestionId: z.string().optional(),
          rightQuestionId: z.string().optional(),
          codes: z.array(ValidationErrorCode).optional(),
        }),
      )
      .min(1),
  }),
]);

const SweepFixture = z.strictObject({
  description: z.string().min(1),
  definition: z.unknown(),
  questions: z.array(z.unknown()).min(1),
  cases: z
    .array(
      z.strictObject({
        description: z.string().min(1),
        answers: z.array(z.strictObject({ questionId: z.string(), value: AnswerValue })),
        rosters: z
          .array(z.strictObject({ groupId: z.string(), instances: z.array(z.string()) }))
          .optional(),
        expected: SweepExpectation,
      }),
    )
    .min(1),
});

/** The shape a scenario pins: codes and the ids each error names, never a message. */
function reported(errors: readonly SubmissionError[]): readonly Record<string, unknown>[] {
  return errors.map((error) => ({
    code: error.code,
    ...("questionId" in error ? { questionId: error.questionId } : {}),
    ...("instanceId" in error && error.instanceId !== undefined
      ? { instanceId: error.instanceId }
      : {}),
    ...("comparisonId" in error ? { comparisonId: error.comparisonId } : {}),
    ...("leftQuestionId" in error ? { leftQuestionId: error.leftQuestionId } : {}),
    ...("rightQuestionId" in error ? { rightQuestionId: error.rightQuestionId } : {}),
    ...("errors" in error ? { codes: error.errors.map((entry) => entry.code) } : {}),
  }));
}

function answerMap(entries: readonly { questionId: string; value: AnswerValue }[]): AnswerMap {
  return new Map(entries.map((entry) => [asKey(entry.questionId), entry.value]));
}

function rosterMap(
  entries: readonly { groupId: string; instances: readonly string[] }[] | undefined,
): RosterMap | undefined {
  return entries === undefined
    ? undefined
    : new Map(
        entries.map((entry) => [
          entry.groupId as GroupId,
          entry.instances.map((instance) => instance as InstanceId),
        ]),
      );
}

const SWEEP_FIXTURES = ["comparison-sweeps.json", "comparison-sweeps-per-instance.json"] as const;

describe.each(SWEEP_FIXTURES)("the submission sweep - %s", (file) => {
  const fixture = SweepFixture.parse(readJson("submissions", file));
  const snapshot = snapshotOf(fixture.definition, fixture.questions);

  for (const sweep of fixture.cases) {
    it(sweep.description, async () => {
      const result = await prepareSubmission(
        snapshot,
        answerMap(sweep.answers),
        rosterMap(sweep.rosters),
      );
      if (sweep.expected.ok) {
        if (!result.ok) {
          throw new Error(`expected a locked submission, got ${JSON.stringify(result.error)}`);
        }
        expect(result.value.answers).toEqual(sweep.expected.answers);
        return;
      }
      if (result.ok) {
        throw new Error("expected a refusal, got a locked submission");
      }
      expect(reported(result.error)).toEqual(sweep.expected.errors);
    });
  }
});

describe("the submission sweep, beyond the fixtures", () => {
  const dates = [
    dateQuestion("q_start", "Start date"),
    dateQuestion("q_middle", "Middle date"),
    dateQuestion("q_end", "End date"),
  ];

  it("reports only the comparison that fails when a form carries two", async () => {
    const snapshot = snapshotOf(
      oneStepForm(
        [pin("q_start"), pin("q_middle"), pin("q_end")],
        [
          comparison("cmp_middle_after_start", "q_middle", "gte", "q_start"),
          comparison("cmp_end_after_middle", "q_end", "gte", "q_middle"),
        ],
      ),
      dates,
    );
    const result = await prepareSubmission(
      snapshot,
      answerMap([
        { questionId: "q_start", value: "2026-01-01" },
        { questionId: "q_middle", value: "2026-02-01" },
        { questionId: "q_end", value: "2026-01-15" },
      ]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(reported(result.error)).toEqual([
        {
          code: "COMPARISON_FAILED",
          comparisonId: "cmp_end_after_middle",
          leftQuestionId: "q_end",
          rightQuestionId: "q_middle",
        },
      ]);
    }
  });

  it("reports a comparison after the per-question pass and before the repeat-count refusal", async () => {
    const snapshot = snapshotOf(
      oneStepForm(
        [group("grp_trips", ["q_start", "q_end"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")],
    );
    const instances = ["ins_a", "ins_b", "ins_c", "ins_d", "ins_e", "ins_f"];
    const result = await prepareSubmission(
      snapshot,
      answerMap([
        { questionId: "ins_a/q_start", value: "2026-02-10" },
        { questionId: "ins_a/q_end", value: "2026-02-01" },
      ]),
      rosterMap([{ groupId: "grp_trips", instances }]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.map((error) => error.code)).toEqual([
        "COMPARISON_FAILED",
        "REPEAT_COUNT_OUT_OF_RANGE",
      ]);
    }
  });

  it("never pairs one instance's answer with another's", async () => {
    const snapshot = snapshotOf(
      oneStepForm(
        [group("grp_trips", ["q_start", "q_end"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")],
    );
    // Every cross-instance pairing fails, so one failure is the proof.
    const result = await prepareSubmission(
      snapshot,
      answerMap([
        { questionId: "ins_one/q_start", value: "2026-01-01" },
        { questionId: "ins_one/q_end", value: "2026-01-05" },
        { questionId: "ins_two/q_start", value: "2026-02-10" },
        { questionId: "ins_two/q_end", value: "2026-02-01" },
      ]),
      rosterMap([{ groupId: "grp_trips", instances: ["ins_one", "ins_two"] }]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toHaveLength(1);
      expect(result.error[0]).toMatchObject({
        code: "COMPARISON_FAILED",
        instanceId: "ins_two",
      });
    }
  });

  it("never names an answer value in its message", async () => {
    const snapshot = snapshotOf(
      oneStepForm(
        [pin("q_start"), pin("q_end")],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")],
    );
    const result = await prepareSubmission(
      snapshot,
      answerMap([
        { questionId: "q_start", value: "2026-01-31" },
        { questionId: "q_end", value: "2026-01-01" },
      ]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const [failure] = result.error;
      expect(failure?.message).toContain("cmp_end_after_start");
      expect(failure?.message).not.toContain("2026-01-31");
      expect(failure?.message).not.toContain("2026-01-01");
    }
  });

  it("locks a form with no comparisons exactly as it did before the field existed", async () => {
    const snapshot = snapshotOf(oneStepForm([pin("q_start")], []), [
      dateQuestion("q_start", "Start date"),
    ]);
    const result = await prepareSubmission(
      snapshot,
      new Map([[asQuestionId("q_start"), "2026-01-01"]]),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.answers).toEqual([{ questionId: "q_start", value: "2026-01-01" }]);
    }
  });

  it("skips a comparison whose group has no live instance", async () => {
    const snapshot = snapshotOf(
      oneStepForm(
        [group("grp_trips", ["q_start", "q_end"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")],
    );
    const result = await prepareSubmission(snapshot, new Map(), rosterMap([]));
    expect(result.ok).toBe(true);
  });
});

describe("a comparison is not a second rule engine", () => {
  it("is invisible to the evaluator: the same answers give the same flow state", async () => {
    const questions = [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")];
    const items = [pin("q_start"), pin("q_end")];
    const without = snapshotOf(oneStepForm(items, []), questions);
    const with_ = snapshotOf(
      oneStepForm(items, [comparison("cmp_end_after_start", "q_end", "gte", "q_start")]),
      questions,
    );
    const answers: AnswerMap = new Map([
      [asQuestionId("q_start"), "2026-01-01"],
      [asQuestionId("q_end"), "2026-01-31"],
    ]);
    const before = await prepareSubmission(without, answers);
    const after = await prepareSubmission(with_, answers);
    expect(before.ok && after.ok).toBe(true);
    if (before.ok && after.ok) {
      expect(after.value.flowState).toEqual(before.value.flowState);
      // The comparison list is not hashed content of its own: the lock is over
      // the answers and the flow state, neither of which it touches.
      expect(after.value.contentHash).toBe(before.value.contentHash);
    }
  });

  it("names a refused side by the key the ledger already uses", async () => {
    const snapshot = snapshotOf(
      oneStepForm(
        [group("grp_trips", ["q_start", "q_end"])],
        [comparison("cmp_end_after_start", "q_end", "gte", "q_start")],
      ),
      [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")],
    );
    const result = await prepareSubmission(
      snapshot,
      answerMap([
        { questionId: "ins_one/q_start", value: "2026-03-01" },
        { questionId: "ins_one/q_end", value: "2026-02-01" },
      ]),
      rosterMap([{ groupId: "grp_trips", instances: ["ins_one"] }]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const [error] = result.error;
      expect(error).toMatchObject({ code: "COMPARISON_FAILED", instanceId: "ins_one" });
      // The pair it names is `answerKey`'s pair: a comparison introduces no second
      // way to name an answer, so nothing new enters the ledger.
      if (error?.code === "COMPARISON_FAILED") {
        expect(answerKey(error.leftQuestionId, error.instanceId)).toBe("ins_one/q_end");
      }
    }
  });
});
