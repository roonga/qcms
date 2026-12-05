import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  canonicalJson,
  compileDraft,
  computeContentHash,
  LockedSubmission,
  parseFormDefinition,
  parseQuestionDefinition,
  prepareSubmission,
  type AnswerMap,
  type AnswerValue,
  type DraftInput,
  type FormDefinition,
  type FrozenSnapshot,
  type QuestionDefinition,
  type QuestionId,
  type QuestionVersionRecord,
  type SubmissionError,
} from "./index.js";

const FIXTURES_DIR = fileURLToPath(new URL("../fixtures/", import.meta.url));

function readJson(...segments: string[]): unknown {
  return JSON.parse(readFileSync(path.join(FIXTURES_DIR, ...segments), "utf8"));
}

function loadForm(file: string): FormDefinition {
  const result = parseFormDefinition(readJson("forms", "valid", file));
  if (!result.ok) {
    throw new Error(`fixture ${file} did not parse: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

function makeQuestion(definition: unknown): QuestionDefinition {
  const result = parseQuestionDefinition(definition);
  if (!result.ok) {
    throw new Error(`test question did not parse: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

function fixtureSnapshot(file: string): FrozenSnapshot {
  const records: QuestionVersionRecord[] = [];
  const published = new Map<QuestionId, Set<number>>();
  for (const entry of readdirSync(path.join(FIXTURES_DIR, "questions", "valid"))) {
    const definition = makeQuestion(readJson("questions", "valid", entry));
    for (const version of [1, 2]) {
      records.push({ questionId: definition.questionId, version, definition });
    }
    published.set(definition.questionId, new Set([1, 2]));
  }
  const byKey = new Map(records.map((r) => [`${r.questionId}@${String(r.version)}`, r]));
  const draft: DraftInput = {
    definition: loadForm(file),
    resolveQuestion: (questionId, version) => byKey.get(`${questionId}@${String(version)}`),
    publishedQuestionVersions: published,
  };
  const result = compileDraft(draft);
  if (!result.ok) {
    throw new Error(`fixture ${file} did not compile: ${JSON.stringify(result.error)}`);
  }
  return result.value.snapshot;
}

// Casts justified: known-valid literals matching the branded patterns, branded
// once here so no call site needs a Result unwrap.
const asQuestionId = (id: string): QuestionId => id as QuestionId;

const opts = (...ids: string[]): AnswerValue => ids as AnswerValue;

function answersOf(entries: readonly [string, AnswerValue][]): AnswerMap {
  return new Map(entries.map(([id, value]) => [asQuestionId(id), value]));
}

async function lockedOf(snapshot: FrozenSnapshot, answers: AnswerMap): Promise<LockedSubmission> {
  const result = await prepareSubmission(snapshot, answers);
  if (!result.ok) {
    throw new Error(`expected ok, got: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

async function errorsOf(
  snapshot: FrozenSnapshot,
  answers: AnswerMap,
): Promise<readonly SubmissionError[]> {
  const result = await prepareSubmission(snapshot, answers);
  if (result.ok) {
    throw new Error("expected err, got ok");
  }
  return result.error;
}

const insurance = () => fixtureSnapshot("insurance.json");

const idOf = (error: SubmissionError): string | null =>
  "questionId" in error ? error.questionId : null;

describe("prepareSubmission - the I9 sweep on the insurance fixture", () => {
  it("locks a complete valid submission (canonical ordered answers)", async () => {
    const locked = await lockedOf(
      insurance(),
      answersOf([
        ["q_accident_count", 20],
        ["q_at_fault_accident", true],
      ]),
    );
    expect(locked.answers).toEqual([
      { questionId: "q_at_fault_accident", value: true },
      { questionId: "q_accident_count", value: 20 },
    ]);
    expect(locked.flowState.complete).toBe(true);
    expect(locked.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(LockedSubmission.safeParse(locked).success).toBe(true);
  });

  it("visible required missing blocks with the correct id list", async () => {
    const empty = await errorsOf(insurance(), answersOf([]));
    expect(empty.map((error) => [error.code, idOf(error)])).toEqual([
      ["MISSING_REQUIRED", "q_at_fault_accident"],
    ]);

    const partial = await errorsOf(insurance(), answersOf([["q_at_fault_accident", true]]));
    expect(partial.map((error) => [error.code, idOf(error)])).toEqual([
      ["MISSING_REQUIRED", "q_accident_count"],
    ]);
  });

  it("a hidden required question does NOT block submit (I6 beats I9)", async () => {
    const locked = await lockedOf(insurance(), answersOf([["q_at_fault_accident", false]]));
    expect(locked.answers).toEqual([{ questionId: "q_at_fault_accident", value: false }]);
    expect(locked.flowState.complete).toBe(true);
  });

  it("a hidden answered question is excluded from the locked set (I6)", async () => {
    const input = answersOf([
      ["q_at_fault_accident", false],
      ["q_accident_count", 20],
    ]);
    expect(input.has(asQuestionId("q_accident_count"))).toBe(true);
    const locked = await lockedOf(insurance(), input);
    expect(locked.answers.map((entry) => entry.questionId)).toEqual(["q_at_fault_accident"]);
    const withoutOrphan = await lockedOf(insurance(), answersOf([["q_at_fault_accident", false]]));
    expect(locked.contentHash).toBe(withoutOrphan.contentHash);
  });

  it("re-validates present visible answers → INVALID_ANSWER with the full constraint list", async () => {
    const errors = await errorsOf(
      insurance(),
      answersOf([
        ["q_at_fault_accident", true],
        ["q_accident_count", -1.5],
      ]),
    );
    expect(errors).toHaveLength(1);
    const [error] = errors;
    expect(error?.code).toBe("INVALID_ANSWER");
    if (error?.code !== "INVALID_ANSWER") {
      throw new Error("unreachable");
    }
    expect(error.questionId).toBe("q_accident_count");
    expect(error.errors.map((nested) => nested.code)).toEqual([
      "VALUE_BELOW_MIN",
      "NOT_AN_INTEGER",
    ]);
    expect(JSON.stringify(errors)).not.toContain("-1.5");
  });

  it("answers for questions not in the form → UNKNOWN_QUESTION (ledger-drift defense)", async () => {
    const errors = await errorsOf(
      insurance(),
      answersOf([
        ["q_at_fault_accident", true],
        ["q_accident_count", 20],
        ["q_zz_drifted", 1],
        ["q_aa_drifted", 2],
      ]),
    );
    expect(errors.map((error) => [error.code, idOf(error)])).toEqual([
      ["UNKNOWN_QUESTION", "q_aa_drifted"],
      ["UNKNOWN_QUESTION", "q_zz_drifted"],
    ]);
  });

  it("reports are complete: every failure kind at once, never first-only", async () => {
    const errors = await errorsOf(
      insurance(),
      answersOf([
        ["q_at_fault_accident", true],
        ["q_accident_count", 0.5],
        ["q_drifted", 1],
      ]),
    );
    expect(errors.map((error) => error.code)).toEqual(["INVALID_ANSWER", "UNKNOWN_QUESTION"]);
  });

  it("FLOW_EVALUATION_FAILED (typed, never thrown) when the snapshot cannot evaluate", async () => {
    const good = insurance();
    const alien: FrozenSnapshot = {
      definition: good.definition,
      questions: good.questions,
      semanticsVersion: 999,
      schemaVersion: good.schemaVersion,
    };
    const errors = await errorsOf(alien, answersOf([["q_drifted", 1]]));
    expect(errors.map((error) => error.code)).toEqual([
      "FLOW_EVALUATION_FAILED",
      "UNKNOWN_QUESTION",
    ]);
    const [failure] = errors;
    if (failure?.code !== "FLOW_EVALUATION_FAILED") {
      throw new Error("unreachable");
    }
    expect(failure.cause.code).toBe("UNSUPPORTED_SEMANTICS_VERSION");
  });
});

describe("prepareSubmission - kitchen-sink (all seven types lock canonically)", () => {
  it("locks a full submission in document order with canonical values", async () => {
    const locked = await lockedOf(
      fixtureSnapshot("kitchen-sink.json"),
      answersOf([
        ["q_coverage_level", "opt_standard"],
        ["q_medical_history", "Asthma since childhood"],
        ["q_preexisting_conditions", opts("opt_asthma", "opt_asthma")],
        ["q_accident_count", 5],
        ["q_at_fault_accident", true],
        ["q_dob", "1990-05-04"],
        ["q_full_name", "Ada Lovelace"],
      ]),
    );
    expect(locked.answers).toEqual([
      { questionId: "q_full_name", value: "Ada Lovelace" },
      { questionId: "q_dob", value: "1990-05-04" },
      { questionId: "q_at_fault_accident", value: true },
      { questionId: "q_accident_count", value: 5 },
      { questionId: "q_preexisting_conditions", value: ["opt_asthma"] },
      { questionId: "q_medical_history", value: "Asthma since childhood" },
      { questionId: "q_coverage_level", value: "opt_standard" },
    ]);
    expect(locked.flowState.complete).toBe(true);
  });
});

describe("prepareSubmission - blank text does not satisfy required (issue #128)", () => {
  const kitchenSink = () => fixtureSnapshot("kitchen-sink.json");

  const withFullName = (value: AnswerValue): AnswerMap =>
    answersOf([
      ["q_full_name", value],
      ["q_dob", "1990-05-04"],
      ["q_at_fault_accident", true],
      ["q_accident_count", 5],
      ["q_preexisting_conditions", opts("opt_asthma")],
      ["q_coverage_level", "opt_standard"],
    ]);

  it.each([
    ["an empty string", ""],
    ["a single space", " "],
    ["a tab and a newline", "\t\n"],
  ])("%s fails the sweep as MISSING_REQUIRED, not as an invalid answer", async (_label, value) => {
    const errors = await errorsOf(kitchenSink(), withFullName(value));
    expect(errors.map((error) => [error.code, idOf(error)])).toEqual([
      ["MISSING_REQUIRED", "q_full_name"],
    ]);
  });

  it("the sweep agrees with the flow state it was evaluated under", async () => {
    const blank = await prepareSubmission(kitchenSink(), withFullName(" "));
    expect(blank.ok).toBe(false);
    const answered = await lockedOf(kitchenSink(), withFullName("Ada Lovelace"));
    expect(answered.flowState.missingRequired).toEqual([]);
    expect(answered.flowState.complete).toBe(true);
  });

  it("a blank OPTIONAL answer is left out of the locked set, never sealed as an answer", async () => {
    const withBlankOptional = new Map(withFullName("Ada Lovelace"));
    withBlankOptional.set(asQuestionId("q_medical_history"), "   ");
    const locked = await lockedOf(kitchenSink(), withBlankOptional);
    expect(locked.answers.map((answer) => answer.questionId)).not.toContain("q_medical_history");
    const omitted = await lockedOf(kitchenSink(), withFullName("Ada Lovelace"));
    expect(locked.contentHash).toBe(omitted.contentHash);
  });

  it("text padded around content still answers, and locks verbatim (no trim on the value)", async () => {
    // The padding is trailing because the fixture's pattern requires a leading
    // letter.
    const padded = new Map(withFullName("Ada Lovelace "));
    padded.set(asQuestionId("q_medical_history"), "  Asthma  ");
    const locked = await lockedOf(kitchenSink(), padded);
    expect(locked.answers).toContainEqual({
      questionId: "q_full_name",
      value: "Ada Lovelace ",
    });
    expect(locked.answers).toContainEqual({
      questionId: "q_medical_history",
      value: "  Asthma  ",
    });
  });
});

describe("prepareSubmission - the day a relative date bound was judged on (ADR-45)", () => {
  const DOB: QuestionId = asQuestionId("q_dob");

  function snapshotWithDateBound(constraints: Record<string, unknown>): FrozenSnapshot {
    const definition = makeQuestion({
      type: "date",
      questionId: "q_dob",
      label: { en: "Date of birth" },
      required: true,
      constraints,
    });
    const form = parseFormDefinition({
      formId: "frm_relative_bound",
      defaultLocale: "en",
      title: { en: "Relative bound" },
      steps: [
        {
          stepId: "stp_one",
          title: { en: "One" },
          items: [{ questionId: "q_dob", version: 1 }],
        },
      ],
      rules: [],
    });
    if (!form.ok) throw new Error("test form did not parse");
    const compiled = compileDraft({
      definition: form.value,
      resolveQuestion: (questionId, version) =>
        questionId === DOB && version === 1
          ? { questionId: DOB, version: 1, definition }
          : undefined,
      publishedQuestionVersions: new Map([[DOB, new Set([1])]]),
    });
    if (!compiled.ok)
      throw new Error(`test form did not compile: ${JSON.stringify(compiled.error)}`);
    return compiled.value.snapshot;
  }

  const relative = () => snapshotWithDateBound({ max: { relativeTo: "today" } });
  const literal = () => snapshotWithDateBound({ max: "2100-12-31" });
  const answers = (value: string) => answersOf([["q_dob", value]]);

  it("records the day inside the hashed content when the snapshot holds one", async () => {
    const result = await prepareSubmission(relative(), answers("2026-12-04"), undefined, {
      today: "2026-12-04",
    });
    if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.error)}`);
    expect(result.value.evaluatedOn).toBe("2026-12-04");
    expect(LockedSubmission.safeParse(result.value).success).toBe(true);
    const rederived = await computeContentHash({
      answers: result.value.answers,
      flowState: result.value.flowState,
      evaluatedOn: result.value.evaluatedOn,
    });
    expect(rederived).toBe(result.value.contentHash);
  });

  it("hashes two different days differently, so the lock cannot be replayed onto another", async () => {
    const first = await prepareSubmission(relative(), answers("2026-12-03"), undefined, {
      today: "2026-12-04",
    });
    const second = await prepareSubmission(relative(), answers("2026-12-03"), undefined, {
      today: "2026-12-05",
    });
    if (!first.ok || !second.ok) throw new Error("expected both to lock");
    expect(first.value.contentHash).not.toBe(second.value.contentHash);
  });

  it("leaves the key absent, and the contentHash shape unchanged, for a form with no relative bound", async () => {
    const withDay = await prepareSubmission(literal(), answers("2026-12-04"), undefined, {
      today: "2026-12-04",
    });
    const withoutDay = await prepareSubmission(literal(), answers("2026-12-04"));
    if (!withDay.ok || !withoutDay.ok) throw new Error("expected both to lock");
    expect("evaluatedOn" in withDay.value).toBe(false);
    expect(withDay.value.contentHash).toBe(withoutDay.value.contentHash);
    expect(withDay.value.contentHash).toBe(
      await computeContentHash({
        answers: withDay.value.answers,
        flowState: withDay.value.flowState,
      }),
    );
  });

  it("refuses the sweep outright when the snapshot needs a day and none was supplied", async () => {
    const result = await prepareSubmission(relative(), answers("2026-12-04"));
    if (result.ok) throw new Error("expected a refusal");
    expect(result.error.map((error) => error.code)).toEqual(["TODAY_NOT_SUPPLIED"]);
  });

  it.each(["today", "2026-13-01", "2026-02-30", "04/12/2026"])(
    "refuses the sweep when the supplied day is %s, which is no day at all",
    async (today) => {
      const result = await prepareSubmission(relative(), answers("2026-12-04"), undefined, {
        today,
      });
      if (result.ok) throw new Error("expected a refusal");
      expect(result.error.map((error) => error.code)).toEqual(["TODAY_NOT_SUPPLIED"]);
    },
  );

  it("refuses it even when the question carrying the bound is unanswered and optional", async () => {
    const optional = snapshotWithDateBound({ min: { relativeTo: "today" } });
    const result = await prepareSubmission(optional, answersOf([]));
    if (result.ok) throw new Error("expected a refusal");
    expect(result.error.map((error) => error.code)).toEqual(["TODAY_NOT_SUPPLIED"]);
  });

  it("re-validates on the submit day: an answer accepted one day fails the next", async () => {
    const accepted = await prepareSubmission(relative(), answers("2026-12-05"), undefined, {
      today: "2026-12-05",
    });
    expect(accepted.ok).toBe(true);
    const refused = await prepareSubmission(relative(), answers("2026-12-05"), undefined, {
      today: "2026-12-04",
    });
    if (refused.ok) throw new Error("expected a refusal");
    expect(
      refused.error.map((error) => [
        error.code,
        "errors" in error ? error.errors.map((entry) => entry.code) : [],
      ]),
    ).toEqual([["INVALID_ANSWER", ["VALUE_ABOVE_MAX"]]]);
  });
});

describe("prepareSubmission - a decimal scale is enforced again at the sweep", () => {
  function scaledSnapshot(): FrozenSnapshot {
    const definition = parseFormDefinition({
      formId: "frm_amount",
      defaultLocale: "en",
      title: { en: "Amount" },
      steps: [
        {
          stepId: "stp_amount",
          title: { en: "Amount" },
          items: [{ questionId: "q_amount", version: 1 }],
        },
      ],
      rules: [],
    });
    if (!definition.ok) {
      throw new Error(`form did not parse: ${JSON.stringify(definition.error)}`);
    }
    const question = makeQuestion({
      type: "number",
      questionId: "q_amount",
      label: { en: "Amount" },
      required: true,
      constraints: { min: 0, max: 1000, decimalPlaces: 2 },
    });
    const record: QuestionVersionRecord = {
      questionId: question.questionId,
      version: 1,
      definition: question,
    };
    const compiled = compileDraft({
      definition: definition.value,
      resolveQuestion: (questionId, version) =>
        questionId === record.questionId && version === 1 ? record : undefined,
      publishedQuestionVersions: new Map([[record.questionId, new Set([1])]]),
    });
    if (!compiled.ok) {
      throw new Error(`form did not compile: ${JSON.stringify(compiled.error)}`);
    }
    return compiled.value.snapshot;
  }

  it("refuses an off-scale answer that reached the ledger by another route", async () => {
    const errors = await errorsOf(scaledSnapshot(), answersOf([["q_amount", 12.345]]));
    expect(errors).toHaveLength(1);
    const [error] = errors;
    if (error?.code !== "INVALID_ANSWER") {
      throw new Error(`expected INVALID_ANSWER, got ${JSON.stringify(errors)}`);
    }
    expect(error.questionId).toBe("q_amount");
    expect(error.errors.map((nested) => nested.code)).toEqual(["TOO_MANY_DECIMAL_PLACES"]);
    expect(JSON.stringify(errors)).not.toContain("12.345");
  });

  it("locks a value on the scale as it stands, never padded to it", async () => {
    const locked = await lockedOf(scaledSnapshot(), answersOf([["q_amount", 12.5]]));
    expect(locked.answers).toEqual([{ questionId: "q_amount", value: 12.5 }]);
  });
});

describe("canonicalJson", () => {
  it("sorts object keys lexicographically at every depth", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });

  it("preserves array order (order is meaning)", () => {
    expect(canonicalJson([3, 1, 2])).toBe("[3,1,2]");
  });

  it("omits undefined object members and nulls undefined array slots", () => {
    expect(canonicalJson({ a: 1, gone: undefined })).toBe('{"a":1}');
    expect(canonicalJson([1, undefined, 2])).toBe("[1,null,2]");
  });

  it("serializes primitives exactly as JSON.stringify", () => {
    expect(canonicalJson("text")).toBe('"text"');
    expect(canonicalJson(1.5)).toBe("1.5");
    expect(canonicalJson(true)).toBe("true");
    expect(canonicalJson(null)).toBe("null");
  });
});

describe("contentHash - stability (exit criterion 3)", () => {
  it("computeContentHash of {} is the well-known SHA-256 of the two bytes '{}'", async () => {
    expect(await computeContentHash({})).toBe(
      "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
    );
  });

  it("is independent of object key order in the hashed content", async () => {
    expect(await computeContentHash({ a: 1, b: [{ x: 1, y: 2 }] })).toBe(
      await computeContentHash({ b: [{ y: 2, x: 1 }], a: 1 }),
    );
  });

  it("is independent of answer-map insertion order", async () => {
    const snapshot = insurance();
    const forward = await lockedOf(
      snapshot,
      answersOf([
        ["q_at_fault_accident", true],
        ["q_accident_count", 20],
      ]),
    );
    const reversed = await lockedOf(
      snapshot,
      answersOf([
        ["q_accident_count", 20],
        ["q_at_fault_accident", true],
      ]),
    );
    expect(forward.contentHash).toBe(reversed.contentHash);
  });

  it("hashes canonical values: NFD and NFC input spellings collide", async () => {
    const snapshot = fixtureSnapshot("kitchen-sink.json");
    const base: readonly [string, AnswerValue][] = [
      ["q_dob", "1990-05-04"],
      ["q_at_fault_accident", false],
      ["q_preexisting_conditions", opts("opt_none")],
      ["q_coverage_level", "opt_basic"],
    ];
    const nfc = await lockedOf(
      snapshot,
      answersOf([...base, ["q_full_name", "Ada".normalize("NFC")]]),
    );
    const nfd = await lockedOf(
      snapshot,
      answersOf([...base, ["q_full_name", "Ada".normalize("NFD")]]),
    );
    expect(nfc.contentHash).toBe(nfd.contentHash);
  });

  it("matches the committed golden hash for the insurance fixture submission", async () => {
    const golden = readJson("submissions", "insurance-golden.json") as {
      answers: Record<string, AnswerValue>;
      contentHash: string;
    };
    const locked = await lockedOf(insurance(), answersOf(Object.entries(golden.answers)));
    // A mismatch is canonicalization drift, which corrupts the audit boundary.
    expect(locked.contentHash).toBe(golden.contentHash);
  });
});
