import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  AnswerValue,
  compileDraft,
  GroupId,
  InstanceAnswerKey,
  InstanceId,
  OptionId,
  parseFormDefinition,
  parseQuestionDefinition,
  prepareSubmission,
  QuestionId,
  SubmissionErrorCode,
  validateAnswer,
  ValidationConstraint,
  ValidationErrorCode,
  type AnswerKey,
  type DraftInput,
  type FormDefinition,
  type FrozenSnapshot,
  type QuestionDefinition,
  type QuestionVersionRecord,
  type RosterMap,
} from "./index.js";

// The format and the change policy are each half's `CORPUS.md`. A committed
// scenario is never edited: `scripts/check-golden-append-only.mjs` guards both
// halves, and a corrected reading is an appended scenario.

const PACKAGE_DIR = fileURLToPath(new URL("../", import.meta.url));
const CORPUS_DIR = path.join(PACKAGE_DIR, "golden", "validation");

/** Code and constraint, never the built-in message: see "What a scenario pins". */
const ExpectedValidationError = z.strictObject({
  code: ValidationErrorCode,
  constraint: ValidationConstraint,
});

const AnswerScenario = z.strictObject({
  description: z.string().min(1),
  definition: z.unknown(),
  value: z.unknown(),
  /**
   * The resolution day a relative bound reads (ADR-45). Declared from the day the
   * format exists so a scenario carrying one is never silently reinterpreted, and
   * refused by the runner until a caller passes it through.
   */
  today: z.string().optional(),
  expected: z.union([
    z.strictObject({ ok: z.literal(true), value: AnswerValue }),
    z.strictObject({ ok: z.literal(false), errors: z.array(ExpectedValidationError).min(1) }),
  ]),
});

/** `questionId` and `groupId` as the error carries them; no message and no `errors` detail. */
const ExpectedSubmissionError = z.strictObject({
  code: SubmissionErrorCode,
  questionId: QuestionId.optional(),
  instanceId: InstanceId.optional(),
  groupId: GroupId.optional(),
  count: z.number().int().min(0).optional(),
  /** The validation codes an INVALID_ANSWER entry carries, in order. */
  codes: z.array(ValidationErrorCode).optional(),
});

const LockedEntry = z.strictObject({
  questionId: QuestionId,
  instanceId: InstanceId.optional(),
  value: AnswerValue,
});

const SubmissionScenario = z.strictObject({
  description: z.string().min(1),
  form: z.string().min(1),
  answers: z.array(
    z.strictObject({ questionId: z.union([QuestionId, InstanceAnswerKey]), value: AnswerValue }),
  ),
  rosters: z.array(z.strictObject({ groupId: GroupId, instances: z.array(InstanceId) })).optional(),
  expected: z.union([
    z.strictObject({ ok: z.literal(true), answers: z.array(LockedEntry) }),
    z.strictObject({ ok: z.literal(false), errors: z.array(ExpectedSubmissionError).min(1) }),
  ]),
});

function readJson(filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function scenarioFiles(half: string): readonly string[] {
  return readdirSync(path.join(CORPUS_DIR, half))
    .filter((file) => file.endsWith(".json"))
    .sort();
}

function load<T extends z.ZodType>(half: string, file: string, schema: T): z.infer<T> {
  const parsed = schema.safeParse(readJson(path.join(CORPUS_DIR, half, file)));
  if (!parsed.success) {
    throw new Error(`scenario ${half}/${file} is malformed: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

const answerScenarios = scenarioFiles("answers").map((file) => ({
  file,
  scenario: load("answers", file, AnswerScenario),
}));

const submissionScenarios = scenarioFiles("submissions").map((file) => ({
  file,
  scenario: load("submissions", file, SubmissionScenario),
}));

function questionDefinition(file: string, raw: unknown): QuestionDefinition {
  const parsed = parseQuestionDefinition(raw);
  if (!parsed.ok) {
    throw new Error(`scenario ${file} definition did not parse: ${JSON.stringify(parsed.error)}`);
  }
  return parsed.value;
}

/**
 * The canonical question fixtures plus the evaluator corpus's own members, so a
 * submission scenario can pin either corpus's frozen forms rather than forking one.
 */
function fixtureStore(): Pick<DraftInput, "resolveQuestion" | "publishedQuestionVersions"> {
  const byKey = new Map<string, QuestionVersionRecord>();
  const published = new Map<QuestionId, Set<number>>();
  const dirs = [
    path.join(PACKAGE_DIR, "fixtures", "questions", "valid"),
    path.join(PACKAGE_DIR, "golden", "evaluator", "questions"),
  ];
  for (const dir of dirs) {
    for (const file of readdirSync(dir).sort()) {
      const definition = questionDefinition(file, readJson(path.join(dir, file)));
      for (const version of [1, 2]) {
        byKey.set(`${definition.questionId}@${String(version)}`, {
          questionId: definition.questionId,
          version,
          definition,
        });
        const versions = published.get(definition.questionId) ?? new Set<number>();
        versions.add(version);
        published.set(definition.questionId, versions);
      }
    }
  }
  return {
    resolveQuestion: (questionId, version) => byKey.get(`${questionId}@${String(version)}`),
    publishedQuestionVersions: published,
  };
}

const store = fixtureStore();
const snapshotCache = new Map<string, FrozenSnapshot>();

function snapshotFor(ref: string): FrozenSnapshot {
  const cached = snapshotCache.get(ref);
  if (cached !== undefined) return cached;
  if (ref.includes("..")) {
    throw new Error(`form ref ${ref} must stay inside packages/core`);
  }
  const form = parseFormDefinition(readJson(path.join(PACKAGE_DIR, ref)));
  if (!form.ok) {
    throw new Error(`corpus form ${ref} did not parse: ${JSON.stringify(form.error)}`);
  }
  const definition: FormDefinition = form.value;
  const published = compileDraft({ definition, ...store });
  if (!published.ok) {
    throw new Error(`corpus form ${ref} did not publish: ${JSON.stringify(published.error)}`);
  }
  snapshotCache.set(ref, published.value.snapshot);
  return published.value.snapshot;
}

function checkAnswerScenario(file: string, scenario: z.infer<typeof AnswerScenario>): void {
  if (scenario.today !== undefined) {
    throw new Error(
      `scenario answers/${file} carries "today", which no caller passes yet; task 127 wires it through`,
    );
  }
  const definition = questionDefinition(`answers/${file}`, scenario.definition);
  const result = validateAnswer(definition, scenario.value);
  if (scenario.expected.ok) {
    if (!result.ok) {
      throw new Error(`expected a valid answer, got ${JSON.stringify(result.error)}`);
    }
    expect(result.value).toEqual(scenario.expected.value);
    return;
  }
  if (result.ok) {
    throw new Error(`expected a refusal, got the canonical value ${JSON.stringify(result.value)}`);
  }
  expect(result.error.map((error) => ({ code: error.code, constraint: error.constraint }))).toEqual(
    scenario.expected.errors,
  );
  for (const error of result.error) {
    expect(error.message.length).toBeGreaterThan(0);
  }
}

async function checkSubmissionScenario(
  file: string,
  scenario: z.infer<typeof SubmissionScenario>,
): Promise<void> {
  const answers = new Map<AnswerKey, AnswerValue>();
  for (const entry of scenario.answers) {
    const key: AnswerKey = entry.questionId;
    if (answers.has(key)) {
      throw new Error(`scenario submissions/${file} answers ${entry.questionId} twice`);
    }
    answers.set(key, entry.value);
  }
  const rosters: RosterMap | undefined =
    scenario.rosters === undefined
      ? undefined
      : new Map(scenario.rosters.map((entry) => [entry.groupId, entry.instances]));

  const result = await prepareSubmission(snapshotFor(scenario.form), answers, rosters);
  if (scenario.expected.ok) {
    if (!result.ok) {
      throw new Error(`expected a locked submission, got ${JSON.stringify(result.error)}`);
    }
    expect(result.value.answers).toEqual(scenario.expected.answers);
    expect(result.value.contentHash).toMatch(/^[0-9a-f]{64}$/);
    return;
  }
  if (result.ok) {
    throw new Error("expected a refusal, got a locked submission");
  }
  expect(
    result.error.map((error) => ({
      code: error.code,
      ...("questionId" in error ? { questionId: error.questionId } : {}),
      ...("instanceId" in error && error.instanceId !== undefined
        ? { instanceId: error.instanceId }
        : {}),
      ...("groupId" in error ? { groupId: error.groupId } : {}),
      ...("count" in error ? { count: error.count } : {}),
      ...("errors" in error ? { codes: error.errors.map((entry) => entry.code) } : {}),
    })),
  ).toEqual(scenario.expected.errors);
}

describe("golden validation corpus - answers (validateAnswer)", () => {
  it("has scenarios to assert", () => {
    expect(answerScenarios.length).toBeGreaterThan(0);
  });

  it("covers every validation error code", () => {
    const pinned = new Set(
      answerScenarios.flatMap(({ scenario }) =>
        scenario.expected.ok ? [] : scenario.expected.errors.map((error) => error.code),
      ),
    );
    expect([...ValidationErrorCode.options].filter((code) => !pinned.has(code))).toEqual([]);
  });

  for (const { file, scenario } of answerScenarios) {
    it(`${file} - ${scenario.description}`, () => {
      checkAnswerScenario(file, scenario);
    });
  }
});

describe("golden validation corpus - submissions (prepareSubmission)", () => {
  it("has scenarios to assert", () => {
    expect(submissionScenarios.length).toBeGreaterThan(0);
  });

  for (const { file, scenario } of submissionScenarios) {
    it(`${file} - ${scenario.description}`, async () => {
      await checkSubmissionScenario(file, scenario);
    });
  }
});

// The runner's own net: a corpus whose assertions pass whatever the scenario says
// pins nothing. Each case takes a committed scenario and mutates its `expected`.
describe("the corpus runner refuses a wrong expectation", () => {
  const answerScenario = (file: string): z.infer<typeof AnswerScenario> =>
    load("answers", file, AnswerScenario);
  const submissionScenario = (file: string): z.infer<typeof SubmissionScenario> =>
    load("submissions", file, SubmissionScenario);

  it("rejects a wrong validation code", () => {
    const scenario = answerScenario("number-not-an-integer.json");
    expect(() => {
      checkAnswerScenario("mutated", {
        ...scenario,
        expected: { ok: false, errors: [{ code: "VALUE_ABOVE_MAX", constraint: "max" }] },
      });
    }).toThrow();
  });

  it("rejects a refusal written as an acceptance", () => {
    const scenario = answerScenario("too-few-selected.json");
    expect(() => {
      checkAnswerScenario("mutated", {
        ...scenario,
        expected: { ok: true, value: AnswerValue.parse(["opt_alpha"]) },
      });
    }).toThrow();
  });

  it("rejects a wrong canonical value", () => {
    const scenario = answerScenario("multi-choice-is-deduplicated.json");
    expect(() => {
      checkAnswerScenario("mutated", {
        ...scenario,
        // Built from branded ids rather than parsed, because parsing would
        // deduplicate the very thing this mutation gets wrong.
        expected: {
          ok: true,
          value: ["opt_alpha", "opt_alpha", "opt_beta"].map((id) => OptionId.parse(id)),
        },
      });
    }).toThrow();
  });

  it("rejects a `today` no caller passes yet", () => {
    const scenario = answerScenario("date-below-min.json");
    expect(() => {
      checkAnswerScenario("mutated", { ...scenario, today: "2026-12-01" });
    }).toThrow(/task 127/u);
  });

  it("rejects a wrong submission error", async () => {
    const scenario = submissionScenario("missing-required-shown-by-a-rule.json");
    await expect(
      checkSubmissionScenario("mutated", {
        ...scenario,
        expected: {
          ok: false,
          errors: [
            { code: "MISSING_REQUIRED", questionId: QuestionId.parse("q_at_fault_accident") },
          ],
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects a locked answer the sweep does not lock", async () => {
    const scenario = submissionScenario("hidden-answer-is-never-locked.json");
    await expect(
      checkSubmissionScenario("mutated", {
        ...scenario,
        expected: {
          ok: true,
          answers: [
            { questionId: QuestionId.parse("q_at_fault_accident"), value: false },
            { questionId: QuestionId.parse("q_accident_count"), value: 2 },
          ],
        },
      }),
    ).rejects.toThrow();
  });
});
