import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  CONDITION_MAX_DEPTH,
  SEMANTICS_VERSION,
  SNAPSHOT_SCHEMA_VERSION,
  compileDraft,
  isRepeatGroup,
  parseFormDefinition,
  parseQuestionDefinition,
  type DraftInput,
  type FormDefinition,
  type PublishError,
  type PublishResult,
  type PublishWarning,
  type QuestionDefinition,
  type QuestionId,
  type QuestionVersionRecord,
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

function makeForm(
  steps: readonly [string, readonly string[]][],
  rules: readonly unknown[],
  overrides: Record<string, unknown> = {},
): FormDefinition {
  const result = parseFormDefinition({
    formId: "frm_test",
    defaultLocale: "en",
    title: { en: "Test" },
    steps: steps.map(([stepId, questionIds]) => ({
      stepId,
      title: { en: stepId },
      items: questionIds.map((questionId) => ({ questionId, version: 1 })),
    })),
    rules,
    ...overrides,
  });
  if (!result.ok) {
    throw new Error(`test form did not parse: ${JSON.stringify(result.error)}`);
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

function boolQ(questionId: string, extra: Record<string, unknown> = {}): QuestionDefinition {
  return makeQuestion({ questionId, type: "boolean", label: { en: questionId }, ...extra });
}

function textQ(questionId: string, extra: Record<string, unknown> = {}): QuestionDefinition {
  return makeQuestion({ questionId, type: "shortText", label: { en: questionId }, ...extra });
}

function dateQ(questionId: string, constraints: Record<string, unknown>): QuestionDefinition {
  return makeQuestion({ questionId, type: "date", label: { en: questionId }, constraints });
}

function multiQ(
  questionId: string,
  optionIds: readonly string[],
  labelFor: (optionId: string) => Record<string, string> = (optionId) => ({ en: optionId }),
): QuestionDefinition {
  return makeQuestion({
    questionId,
    type: "multiChoice",
    label: { en: questionId },
    options: optionIds.map((optionId) => ({ optionId, label: labelFor(optionId) })),
  });
}

function record(definition: QuestionDefinition, version = 1): QuestionVersionRecord {
  return { questionId: definition.questionId, version, definition };
}

function makeStore(
  records: readonly QuestionVersionRecord[],
  unpublished: readonly string[] = [],
): Pick<DraftInput, "resolveQuestion" | "publishedQuestionVersions"> {
  const byKey = new Map<string, QuestionVersionRecord>();
  const published = new Map<QuestionId, Set<number>>();
  for (const entry of records) {
    const key = `${entry.questionId}@${String(entry.version)}`;
    byKey.set(key, entry);
    if (!unpublished.includes(key)) {
      const versions = published.get(entry.questionId) ?? new Set<number>();
      versions.add(entry.version);
      published.set(entry.questionId, versions);
    }
  }
  return {
    resolveQuestion: (questionId, version) => byKey.get(`${questionId}@${String(version)}`),
    publishedQuestionVersions: published,
  };
}

function fixtureStore(): Pick<DraftInput, "resolveQuestion" | "publishedQuestionVersions"> {
  const records: QuestionVersionRecord[] = [];
  for (const file of readdirSync(path.join(FIXTURES_DIR, "questions", "valid"))) {
    const definition = makeQuestion(readJson("questions", "valid", file));
    records.push(record(definition, 1), record(definition, 2));
  }
  return makeStore(records);
}

function errorsOf(result: PublishResult): readonly PublishError[] {
  if (result.ok) {
    throw new Error("expected err, got ok");
  }
  return result.error;
}

function outcomeOf(result: PublishResult) {
  if (!result.ok) {
    throw new Error(`expected ok, got errors: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

function snapshotOf(result: PublishResult) {
  return outcomeOf(result).snapshot;
}

function warningsOf(result: PublishResult): readonly PublishWarning[] {
  return outcomeOf(result).warnings;
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`no element at ${String(index)}`);
  }
  return item;
}

function twoStepDraft(
  rules: readonly unknown[],
  overrides: Record<string, unknown> = {},
): DraftInput {
  return {
    definition: makeForm(
      [
        ["stp_one", ["q_a"]],
        ["stp_two", ["q_b"]],
      ],
      rules,
      overrides,
    ),
    ...makeStore([record(boolQ("q_a")), record(textQ("q_b"))]),
  };
}

const showBWhenA = {
  ruleId: "rul_one",
  when: { op: "equals", questionId: "q_a", value: true },
  show: ["q_b"],
};

describe("compileDraft - success path", () => {
  it("compiles the kitchen-sink, insurance, and minimal fixtures", () => {
    const store = fixtureStore();
    for (const file of ["kitchen-sink.json", "insurance.json", "minimal.json"]) {
      const definition = loadForm(file);
      const snapshot = snapshotOf(compileDraft({ definition, ...store }));
      expect(snapshot.definition).toEqual(definition);
      expect(snapshot.semanticsVersion).toBe(SEMANTICS_VERSION);
      expect(snapshot.schemaVersion).toBe(SNAPSHOT_SCHEMA_VERSION);
      expect(
        snapshot.questions.map((entry) => `${entry.questionId}@${String(entry.version)}`),
      ).toEqual(
        definition.steps.flatMap((step) =>
          step.items
            .flatMap((item) => (isRepeatGroup(item) ? item.items : [item]))
            .map((item) => `${item.questionId}@${String(item.version)}`),
        ),
      );
    }
  });

  it("embeds the pinned version's definition, not some other version", () => {
    const snapshot = snapshotOf(compileDraft(twoStepDraft([showBWhenA])));
    expect(at(snapshot.questions, 0).definition.type).toBe("boolean");
    expect(at(snapshot.questions, 1).definition.type).toBe("shortText");
  });

  it("deep-freezes the snapshot: mutation throws in strict mode (I1)", () => {
    const snapshot = snapshotOf(compileDraft(twoStepDraft([showBWhenA])));

    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.definition)).toBe(true);
    expect(Object.isFrozen(snapshot.definition.steps)).toBe(true);
    expect(Object.isFrozen(at(snapshot.definition.rules, 0))).toBe(true);
    expect(Object.isFrozen(at(snapshot.questions, 0).definition)).toBe(true);

    expect(() => {
      (snapshot as { semanticsVersion: number }).semanticsVersion = 99;
    }).toThrow(TypeError);
    expect(() => {
      (snapshot.definition.title as Record<string, string>)["en"] = "mutated";
    }).toThrow(TypeError);
    expect(() => {
      (snapshot.definition.steps as unknown as unknown[]).push({});
    }).toThrow(TypeError);
    expect(() => {
      (at(snapshot.questions, 0).definition.label as Record<string, string>)["en"] = "mutated";
    }).toThrow(TypeError);
  });

  it("freezes a clone: the caller's draft definition stays editable", () => {
    const draft = twoStepDraft([showBWhenA]);
    const snapshot = snapshotOf(compileDraft(draft));
    expect(Object.isFrozen(draft.definition)).toBe(false);
    expect(snapshot.definition).not.toBe(draft.definition);
    (draft.definition.title as Record<string, string>)["en"] = "edited";
    expect(snapshot.definition.title).toEqual({ en: "Test" });
  });

  it("is deterministic: same draft and lookups yield a structurally identical snapshot (I7)", () => {
    const draft = twoStepDraft([showBWhenA]);
    const first = snapshotOf(compileDraft(draft));
    const second = snapshotOf(compileDraft(draft));
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(second).not.toBe(first);
  });
});

describe("compileDraft - each invariant violated alone yields only its error", () => {
  it("DANGLING_QUESTION_REF: a pin that does not resolve", () => {
    const draft = twoStepDraft([showBWhenA]);
    const errors = errorsOf(compileDraft({ ...draft, ...makeStore([record(boolQ("q_a"))]) }));
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DANGLING_QUESTION_REF",
        path: { question: "q_b", step: "stp_two" },
      }),
    ]);
  });

  it("DANGLING_QUESTION_REF: a resolver returning a mismatched record is unresolvable", () => {
    const draft = twoStepDraft([showBWhenA]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        resolveQuestion: (questionId, version) =>
          questionId === "q_b"
            ? record(textQ("q_b"), 7)
            : draft.resolveQuestion(questionId, version),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DANGLING_QUESTION_REF",
        path: { question: "q_b", step: "stp_two" },
      }),
    ]);
  });

  it("UNPUBLISHED_QUESTION_PIN: a pin onto a draft (unpublished) version", () => {
    const draft = twoStepDraft([showBWhenA]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(textQ("q_b"))], ["q_b@1"]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "UNPUBLISHED_QUESTION_PIN",
        path: { step: "stp_two", question: "q_b", version: 1 },
      }),
    ]);
  });

  it("allowUnpublishedPins: the admin preview compiles that same pin", () => {
    const draft = twoStepDraft([showBWhenA]);
    const result = compileDraft({
      ...draft,
      ...makeStore([record(boolQ("q_a")), record(textQ("q_b"))], ["q_b@1"]),
      allowUnpublishedPins: true,
    });
    expect(result.ok).toBe(true);
  });

  it("allowUnpublishedPins: a pin that does not resolve at all is still refused", () => {
    const draft = twoStepDraft([showBWhenA]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a"))], []),
        allowUnpublishedPins: true,
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DANGLING_QUESTION_REF",
        path: { question: "q_b", step: "stp_two" },
      }),
    ]);
  });

  it("DANGLING_QUESTION_REF: a rule reading a question not pinned in the form", () => {
    const errors = errorsOf(
      compileDraft(
        twoStepDraft([
          { ruleId: "rul_one", when: { op: "answered", questionId: "q_missing" }, show: ["q_b"] },
        ]),
      ),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DANGLING_QUESTION_REF",
        path: { question: "q_missing", rule: "rul_one" },
      }),
    ]);
  });

  it("DANGLING_QUESTION_REF: a rule showing a question not pinned in the form", () => {
    const errors = errorsOf(
      compileDraft(
        twoStepDraft([
          { ruleId: "rul_one", when: { op: "answered", questionId: "q_a" }, show: ["q_missing"] },
        ]),
      ),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DANGLING_QUESTION_REF",
        path: { question: "q_missing", rule: "rul_one" },
      }),
    ]);
  });

  it("DANGLING_STEP_REF: a rule showing a step not in the form", () => {
    const errors = errorsOf(
      compileDraft(
        twoStepDraft([
          { ruleId: "rul_one", when: { op: "answered", questionId: "q_a" }, show: ["stp_missing"] },
        ]),
      ),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DANGLING_STEP_REF",
        path: { rule: "rul_one", step: "stp_missing" },
      }),
    ]);
  });

  it("DANGLING_OPTION_REF: a rule referencing an option the pinned version does not declare", () => {
    const definition = makeForm(
      [
        ["stp_one", ["q_m"]],
        ["stp_two", ["q_b"]],
      ],
      [
        {
          ruleId: "rul_one",
          when: { op: "contains", questionId: "q_m", value: "opt_missing" },
          show: ["q_b"],
        },
      ],
    );
    const errors = errorsOf(
      compileDraft({
        definition,
        ...makeStore([record(multiQ("q_m", ["opt_a"])), record(textQ("q_b"))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DANGLING_OPTION_REF",
        path: { rule: "rul_one", question: "q_m", option: "opt_missing" },
      }),
    ]);
  });

  it("RULE_BACKWARD_TARGET: a target at or before a referenced question (ADR-16)", () => {
    const errors = errorsOf(
      compileDraft(
        twoStepDraft([
          { ruleId: "rul_one", when: { op: "answered", questionId: "q_b" }, show: ["q_a"] },
        ]),
      ),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "RULE_BACKWARD_TARGET",
        path: { rule: "rul_one", target: "q_a" },
      }),
    ]);
  });

  it("RULE_CYCLE: a reads→shows cycle (with its structurally unavoidable backward edge)", () => {
    const errors = errorsOf(
      compileDraft(
        twoStepDraft([
          { ruleId: "rul_one", when: { op: "answered", questionId: "q_a" }, show: ["q_b"] },
          { ruleId: "rul_two", when: { op: "answered", questionId: "q_b" }, show: ["q_a"] },
        ]),
      ),
    );
    expect(errors.map((entry) => entry.code).sort()).toEqual([
      "RULE_BACKWARD_TARGET",
      "RULE_CYCLE",
    ]);
    const cycle = errors.find((entry) => entry.code === "RULE_CYCLE");
    expect(cycle?.path).toEqual({ rules: ["rul_one", "rul_two"] });
  });

  it("RULE_TYPE_MISMATCH: an operator applied to an incompatible question type", () => {
    const errors = errorsOf(
      compileDraft(
        twoStepDraft([
          { ruleId: "rul_one", when: { op: "gt", questionId: "q_a", value: 1 }, show: ["q_b"] },
        ]),
      ),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "RULE_TYPE_MISMATCH",
        path: { rule: "rul_one", question: "q_a" },
      }),
    ]);
  });

  it("RULE_DEPTH_EXCEEDED: the condition nesting cap is enforced at publish too", () => {
    const base = twoStepDraft([]);
    let when: unknown = { op: "answered", questionId: "q_a" };
    for (let i = 0; i < CONDITION_MAX_DEPTH; i += 1) {
      when = { op: "not", condition: when };
    }
    // Cast justified: parse refuses an over-deep rule, so such a definition can
    // only be hand-built, and publish must still report it.
    const definition = {
      ...base.definition,
      rules: [{ ruleId: "rul_deep", when, show: ["q_b"] }],
    } as FormDefinition;
    const errors = errorsOf(compileDraft({ ...base, definition }));
    expect(errors).toEqual([
      expect.objectContaining({ code: "RULE_DEPTH_EXCEEDED", path: { rule: "rul_deep" } }),
    ]);
  });

  it("DUPLICATE_STEP_ID: re-checked with a domain path on hand-built definitions", () => {
    const base = twoStepDraft([]);
    const stepOne = at(base.definition.steps, 0);
    const stepTwo = at(base.definition.steps, 1);
    const definition: FormDefinition = {
      ...base.definition,
      steps: [stepOne, { ...stepTwo, stepId: stepOne.stepId }],
    };
    const errors = errorsOf(compileDraft({ ...base, definition }));
    expect(errors).toEqual([
      expect.objectContaining({ code: "DUPLICATE_STEP_ID", path: { step: "stp_one" } }),
    ]);
  });

  it("DUPLICATE_QUESTION_IN_FORM: re-checked with a domain path on hand-built definitions", () => {
    const base = twoStepDraft([]);
    const stepOne = at(base.definition.steps, 0);
    const stepTwo = at(base.definition.steps, 1);
    const definition: FormDefinition = {
      ...base.definition,
      steps: [stepOne, { ...stepTwo, items: [at(stepOne.items, 0)] }],
    };
    const errors = errorsOf(compileDraft({ ...base, definition }));
    expect(errors).toEqual([
      expect.objectContaining({
        code: "DUPLICATE_QUESTION_IN_FORM",
        path: { step: "stp_two", question: "q_a" },
      }),
    ]);
  });

  it("LOCALE_INCOMPLETE: form title missing the default locale (I3)", () => {
    const errors = errorsOf(compileDraft(twoStepDraft([], { title: { fr: "Essai" } })));
    expect(errors).toEqual([
      expect.objectContaining({ code: "LOCALE_INCOMPLETE", path: { locale: "en" } }),
    ]);
  });

  it("LOCALE_INCOMPLETE: step title missing the default locale", () => {
    const parsed = parseFormDefinition({
      formId: "frm_test",
      defaultLocale: "en",
      title: { en: "Test" },
      steps: [
        { stepId: "stp_one", title: { en: "One" }, items: [{ questionId: "q_a", version: 1 }] },
        { stepId: "stp_two", title: { fr: "Deux" }, items: [{ questionId: "q_b", version: 1 }] },
      ],
      rules: [],
    });
    if (!parsed.ok) {
      throw new Error("test form did not parse");
    }
    const errors = errorsOf(
      compileDraft({
        definition: parsed.value,
        ...makeStore([record(boolQ("q_a")), record(textQ("q_b"))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "LOCALE_INCOMPLETE",
        path: { locale: "en", step: "stp_two" },
      }),
    ]);
  });

  it("LOCALE_INCOMPLETE: pinned question label missing the default locale", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([
          record(boolQ("q_a")),
          record(makeQuestion({ questionId: "q_b", type: "shortText", label: { fr: "B" } })),
        ]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "LOCALE_INCOMPLETE",
        path: { locale: "en", question: "q_b" },
      }),
    ]);
  });

  it("LOCALE_INCOMPLETE: optional help text, when present, must carry the default locale", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a", { help: { fr: "Aide" } })), record(textQ("q_b"))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "LOCALE_INCOMPLETE",
        path: { locale: "en", question: "q_a" },
      }),
    ]);
  });

  it("LOCALE_INCOMPLETE: option label missing the default locale", () => {
    const definition = makeForm([["stp_one", ["q_m"]]], []);
    const errors = errorsOf(
      compileDraft({
        definition,
        ...makeStore([
          record(
            multiQ("q_m", ["opt_a", "opt_b"], (optionId) =>
              optionId === "opt_b" ? { fr: "Bé" } : { en: optionId },
            ),
          ),
        ]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "LOCALE_INCOMPLETE",
        path: { locale: "en", question: "q_m", option: "opt_b" },
      }),
    ]);
  });
});

describe("compileDraft - author-supplied validation messages (ADR-32, task 048)", () => {
  const plate = (messages: Record<string, unknown>): QuestionDefinition =>
    textQ("q_b", { required: true, constraints: { minLength: 3 }, messages });

  it("publishes a message keyed by a constraint the question carries", () => {
    const draft = twoStepDraft([]);
    const result = compileDraft({
      ...draft,
      ...makeStore([
        record(boolQ("q_a")),
        record(plate({ required: { en: "Plate needed" }, minLength: { en: "At least 3" } })),
      ]),
    });
    expect(result.ok).toBe(true);
  });

  it("ORPHAN_MESSAGE_KEY: a message for a constraint the type does not have", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(plate({ minSelected: { en: "Pick one" } }))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "ORPHAN_MESSAGE_KEY",
        path: { question: "q_b", constraint: "minSelected" },
      }),
    ]);
  });

  it("ORPHAN_MESSAGE_KEY: a message for a constraint the type has but this question does not set", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(plate({ maxLength: { en: "Too long" } }))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "ORPHAN_MESSAGE_KEY",
        path: { question: "q_b", constraint: "maxLength" },
      }),
    ]);
  });

  it("ORPHAN_MESSAGE_KEY: a longText minLength message on a question with no minimum", () => {
    const draft = twoStepDraft([]);
    const notes = (constraints: Record<string, number>): QuestionDefinition =>
      makeQuestion({
        questionId: "q_b",
        type: "longText",
        label: { en: "What happened?" },
        constraints,
        messages: { minLength: { en: "A sentence or two, please" } },
      });
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(notes({ maxLength: 400 }))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "ORPHAN_MESSAGE_KEY",
        path: { question: "q_b", constraint: "minLength" },
      }),
    ]);

    expect(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(notes({ minLength: 40, maxLength: 400 }))]),
      }).ok,
    ).toBe(true);
  });

  it("ORPHAN_MESSAGE_KEY: a `required` message on a question that is not required", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([
          record(boolQ("q_a", { messages: { required: { en: "Answer this" } } })),
          record(textQ("q_b")),
        ]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "ORPHAN_MESSAGE_KEY",
        path: { question: "q_a", constraint: "required" },
      }),
    ]);
  });

  it("reports every orphan key, in canonical order, never first-only", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([
          record(boolQ("q_a")),
          record(plate({ pattern: { en: "Bad format" }, maxLength: { en: "Too long" } })),
        ]),
      }),
    );
    expect(errors.map((entry) => entry.code)).toEqual(["ORPHAN_MESSAGE_KEY", "ORPHAN_MESSAGE_KEY"]);
    expect(errors.map((entry) => (entry.path as { constraint: string }).constraint)).toEqual([
      "maxLength",
      "pattern",
    ]);
  });

  it("LOCALE_INCOMPLETE: a message missing the default locale (I3 covers messages too)", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(plate({ minLength: { fr: "Au moins 3" } }))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "LOCALE_INCOMPLETE",
        path: { locale: "en", question: "q_b" },
      }),
    ]);
  });
});

describe("compileDraft - boolean label overrides (ADR-36, task 048)", () => {
  it("publishes a boolean carrying one or both label overrides", () => {
    const draft = twoStepDraft([]);
    const result = compileDraft({
      ...draft,
      ...makeStore([
        record(boolQ("q_a", { yesLabel: { en: "I tow" } })),
        record(boolQ("q_b", { yesLabel: { en: "Yep" }, noLabel: { en: "Nope" } })),
      ]),
    });
    expect(result.ok).toBe(true);
  });

  it("LOCALE_INCOMPLETE: a boolean label override missing the default locale", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a", { noLabel: { fr: "Non" } })), record(boolQ("q_b"))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "LOCALE_INCOMPLETE",
        path: { locale: "en", question: "q_a" },
      }),
    ]);
  });
});

describe("compileDraft - error accumulation", () => {
  it("a draft violating three invariants reports all three in one result", () => {
    const draft = twoStepDraft(
      [{ ruleId: "rul_one", when: { op: "answered", questionId: "q_a" }, show: ["stp_missing"] }],
      { title: { fr: "Essai" } },
    );
    const errors = errorsOf(compileDraft({ ...draft, ...makeStore([record(boolQ("q_a"))]) }));
    expect(errors).toHaveLength(3);
    expect(errors.map((entry) => entry.code).sort()).toEqual([
      "DANGLING_QUESTION_REF",
      "DANGLING_STEP_REF",
      "LOCALE_INCOMPLETE",
    ]);
  });

  it("error order is deterministic across calls", () => {
    const draft = twoStepDraft(
      [{ ruleId: "rul_one", when: { op: "answered", questionId: "q_a" }, show: ["stp_missing"] }],
      { title: { fr: "Essai" } },
    );
    const store = makeStore([record(boolQ("q_a"))]);
    const first = errorsOf(compileDraft({ ...draft, ...store }));
    const second = errorsOf(compileDraft({ ...draft, ...store }));
    expect(second).toEqual(first);
  });
});

describe("compileDraft - blank authored text (issue #366)", () => {
  it("BLANK_LOCALIZED_TEXT: a whitespace-only question label names the question and locale", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(textQ("q_b", { label: { en: "   " } }))]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "BLANK_LOCALIZED_TEXT",
        path: { locale: "en", question: "q_b" },
      }),
    ]);
    expect(at(errors, 0).message).toContain('"q_b"');
    expect(at(errors, 0).message).toContain('"en"');
  });

  it("BLANK_LOCALIZED_TEXT: the form title and a step title are checked too", () => {
    const errors = errorsOf(compileDraft(twoStepDraft([], { title: { en: "\t\n " } })));
    expect(errors).toEqual([
      expect.objectContaining({ code: "BLANK_LOCALIZED_TEXT", path: { locale: "en" } }),
    ]);
  });

  it("BLANK_LOCALIZED_TEXT: a non-default locale is reported and names that locale", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([
          record(boolQ("q_a")),
          record(textQ("q_b", { label: { en: "Name", "fr-CA": " " } })),
        ]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "BLANK_LOCALIZED_TEXT",
        path: { locale: "fr-CA", question: "q_b" },
      }),
    ]);
  });

  it("a blank default-locale value is one error, not also a LOCALE_INCOMPLETE", () => {
    const draft = twoStepDraft([]);
    const errors = errorsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(textQ("q_b", { label: { en: " " } }))]),
      }),
    );
    expect(errors.map((entry) => entry.code)).toEqual(["BLANK_LOCALIZED_TEXT"]);
  });

  it("option labels and help text are covered, with the option in the path", () => {
    const definition = makeForm([["stp_one", ["q_a"]]], []);
    const errors = errorsOf(
      compileDraft({
        definition,
        ...makeStore([
          record(
            multiQ("q_a", ["opt_x", "opt_y"], (optionId) =>
              optionId === "opt_y" ? { en: "  " } : { en: optionId },
            ),
          ),
        ]),
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        code: "BLANK_LOCALIZED_TEXT",
        path: { locale: "en", question: "q_a", option: "opt_y" },
      }),
    ]);
  });

  it("the LocalizedText schema itself stays permissive (R1: published snapshots keep parsing)", () => {
    expect(() => textQ("q_b", { label: { en: "   " } })).not.toThrow();
  });
});

describe("compileDraft - warnings (issue #123)", () => {
  const CHOICES = "q_choices";

  function multiChoiceDraft(rules: readonly unknown[]): DraftInput {
    return {
      definition: makeForm(
        [
          ["stp_one", [CHOICES, "q_detail"]],
          ["stp_two", ["q_later"]],
        ],
        rules,
      ),
      ...makeStore([
        record(multiQ(CHOICES, ["opt_a", "opt_b"])),
        record(textQ("q_detail")),
        record(textQ("q_later")),
      ]),
    };
  }

  const sameStepRule = {
    ruleId: "rul_same",
    when: { op: "contains", questionId: CHOICES, value: "opt_a" },
    show: ["q_detail"],
  };

  it("MULTICHOICE_SAME_STEP_TARGET: names the rule, the question read, and the target", () => {
    const warnings = warningsOf(compileDraft(multiChoiceDraft([sameStepRule])));
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "MULTICHOICE_SAME_STEP_TARGET",
        path: { rule: "rul_same", question: CHOICES, target: "q_detail", step: "stp_one" },
      }),
    ]);
    const { message } = at(warnings, 0);
    expect(message).toContain('"rul_same"');
    expect(message).toContain(`"${CHOICES}"`);
    expect(message).toContain('"q_detail"');
  });

  it("a warning never refuses the publish: the snapshot is still returned", () => {
    const result = compileDraft(multiChoiceDraft([sameStepRule]));
    expect(result.ok).toBe(true);
    expect(snapshotOf(result).definition.formId).toBe("frm_test");
  });

  it("a cross-step target is silent: that is the ordinary case (ADR-31)", () => {
    const warnings = warningsOf(
      compileDraft(
        multiChoiceDraft([
          {
            ruleId: "rul_cross",
            when: { op: "contains", questionId: CHOICES, value: "opt_a" },
            show: ["q_later"],
          },
        ]),
      ),
    );
    expect(warnings).toEqual([]);
  });

  it("a whole-step target is silent: only a QuestionId target is advised on", () => {
    const warnings = warningsOf(
      compileDraft(
        multiChoiceDraft([
          {
            ruleId: "rul_step",
            when: { op: "contains", questionId: CHOICES, value: "opt_a" },
            show: ["stp_two"],
          },
        ]),
      ),
    );
    expect(warnings).toEqual([]);
  });

  it("a rule reading a non-multiChoice question targeting the same step is silent", () => {
    const definition = makeForm(
      [
        ["stp_one", ["q_a", "q_b"]],
        ["stp_two", ["q_c"]],
      ],
      [
        {
          ruleId: "rul_bool",
          when: { op: "equals", questionId: "q_a", value: true },
          show: ["q_b"],
        },
      ],
    );
    const warnings = warningsOf(
      compileDraft({
        definition,
        ...makeStore([record(boolQ("q_a")), record(textQ("q_b")), record(textQ("q_c"))]),
      }),
    );
    expect(warnings).toEqual([]);
  });

  it("a clean draft with nothing to advise carries an empty warning list", () => {
    expect(warningsOf(compileDraft(twoStepDraft([showBWhenA])))).toEqual([]);
  });

  it("PATTERN_CLASS_SET_AMBIGUOUS: an unescaped '&&' inside a character class (issue #53)", () => {
    const draft = twoStepDraft([]);
    const warnings = warningsOf(
      compileDraft({
        ...draft,
        ...makeStore([
          record(boolQ("q_a")),
          record(textQ("q_b", { constraints: { pattern: "^[a&&b]+$" } })),
        ]),
      }),
    );
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "PATTERN_CLASS_SET_AMBIGUOUS",
        path: { question: "q_b" },
      }),
    ]);
    expect(at(warnings, 0).message).toContain("&&");
  });

  function dateBoundWarnings(constraints: Record<string, unknown>): readonly PublishWarning[] {
    const draft = twoStepDraft([]);
    return warningsOf(
      compileDraft({
        ...draft,
        ...makeStore([record(boolQ("q_a")), record(dateQ("q_b", constraints))]),
      }),
    );
  }

  it("DATE_BOUNDS_NOT_COMPARABLE: a fixed bound paired with a relative one (ADR-45)", () => {
    const warnings = dateBoundWarnings({ min: "2026-01-01", max: { relativeTo: "today" } });
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "DATE_BOUNDS_NOT_COMPARABLE",
        path: { question: "q_b" },
      }),
    ]);
  });

  it("DATE_BOUNDS_NOT_COMPARABLE: two relative bounds in different units", () => {
    const warnings = dateBoundWarnings({
      min: { relativeTo: "today", offset: { unit: "years", amount: -1 } },
      max: { relativeTo: "today", offset: { unit: "days", amount: 30 } },
    });
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "DATE_BOUNDS_NOT_COMPARABLE",
        path: { question: "q_b" },
      }),
    ]);
  });

  it("DATE_BOUNDS_NOT_COMPARABLE: the pair parse accepted because it needs the day", () => {
    // Parse cannot order two days against one month, so publish is where the author
    // hears about it: accepted as a definition, warned about as a window.
    const warnings = dateBoundWarnings({
      min: { relativeTo: "today", offset: { unit: "days", amount: 2 } },
      max: { relativeTo: "today", offset: { unit: "months", amount: 1 } },
    });
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "DATE_BOUNDS_NOT_COMPARABLE",
        path: { question: "q_b" },
      }),
    ]);
  });

  it.each([
    ["two literal bounds", { min: "2026-01-01", max: "2026-12-31" }],
    [
      "two relative bounds in one unit",
      {
        min: { relativeTo: "today", offset: { unit: "days", amount: 1 } },
        max: { relativeTo: "today", offset: { unit: "days", amount: 90 } },
      },
    ],
    [
      "a relative bound paired with an offsetless one",
      {
        min: { relativeTo: "today" },
        max: { relativeTo: "today", offset: { unit: "months", amount: 3 } },
      },
    ],
    ["one bound only", { max: { relativeTo: "today" } }],
  ])("%s is judged at parse and warns nothing", (_label, constraints) => {
    expect(dateBoundWarnings(constraints)).toEqual([]);
  });

  it("a single '&' in a class reads the same under both flags and is silent", () => {
    const draft = twoStepDraft([]);
    const warnings = warningsOf(
      compileDraft({
        ...draft,
        ...makeStore([
          record(boolQ("q_a")),
          record(textQ("q_b", { constraints: { pattern: "^[a&b]+$" } })),
        ]),
      }),
    );
    expect(warnings).toEqual([]);
  });

  it("an ordinary pattern is silent", () => {
    const draft = twoStepDraft([]);
    const warnings = warningsOf(
      compileDraft({
        ...draft,
        ...makeStore([
          record(boolQ("q_a")),
          record(textQ("q_b", { constraints: { pattern: "^[a-z]+$" } })),
        ]),
      }),
    );
    expect(warnings).toEqual([]);
  });
});
