import { describe, expect, it } from "vitest";

import {
  authoredMessageKeys,
  compileDraft,
  CONSENT_REFUSAL_MESSAGE,
  isConsentQuestion,
  parseFormDefinition,
  parseQuestionDefinition,
  publishErrorLocation,
  publishWarningLocation,
  validateAnswer,
  type DraftInput,
  type PublishError,
  type PublishWarning,
  type QuestionDefinition,
  type QuestionId,
  type QuestionVersionRecord,
} from "./index.js";

const CONSENT: Readonly<Record<string, unknown>> = {
  type: "boolean",
  questionId: "q_terms_agreed",
  label: { en: "Terms of service" },
  help: { en: "These terms cover how we use your data and how long we keep it." },
  required: true,
  yesLabel: { en: "I agree to the terms of service" },
  constraints: { requiredTrue: true },
};

function parse(overrides: Readonly<Record<string, unknown>> = {}): QuestionDefinition {
  const result = parseQuestionDefinition({ ...CONSENT, ...overrides });
  if (!result.ok) {
    throw new Error(`test question did not parse: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

function refusalCodes(overrides: Readonly<Record<string, unknown>>): readonly string[] {
  const result = parseQuestionDefinition({ ...CONSENT, ...overrides });
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.error.map((issue) => issue.code);
}

interface Published {
  readonly errors: readonly PublishError[];
  readonly warnings: readonly PublishWarning[];
}

function publish(
  questions: readonly QuestionDefinition[],
  rawForm: Readonly<Record<string, unknown>>,
): Published {
  const parsed = parseFormDefinition(rawForm);
  if (!parsed.ok) {
    throw new Error(`test form did not parse: ${JSON.stringify(parsed.error)}`);
  }
  const records = new Map<string, QuestionVersionRecord>();
  const published = new Map<QuestionId, Set<number>>();
  for (const definition of questions) {
    records.set(`${definition.questionId}@1`, {
      questionId: definition.questionId,
      version: 1,
      definition,
    });
    published.set(definition.questionId, new Set([1]));
  }
  const draft: DraftInput = {
    definition: parsed.value,
    resolveQuestion: (questionId, version) => records.get(`${questionId}@${String(version)}`),
    publishedQuestionVersions: published,
  };
  const result = compileDraft(draft);
  return result.ok
    ? { errors: [], warnings: result.value.warnings }
    : { errors: result.error, warnings: [] };
}

function stackedForm(presentation: string): Readonly<Record<string, unknown>> {
  return {
    formId: "frm_consent",
    defaultLocale: "en",
    title: { en: "Terms" },
    steps: [
      {
        stepId: "stp_terms",
        title: { en: "Before you start" },
        items: [
          {
            groupId: "grp_signatories",
            label: { en: "Signatories" },
            instanceLabel: { en: "Signatory {n}" },
            items: [{ questionId: "q_terms_agreed", version: 1 }],
            count: { source: "fixed", count: 2 },
            presentation,
          },
        ],
      },
    ],
    rules: [],
  };
}

/* Conditions here are raw JSON on its way into the parser, so they are untyped: a branded
   `Condition` would need QuestionId.parse on every literal and prove nothing extra. */
function ruledForm(when: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  return {
    formId: "frm_consent",
    defaultLocale: "en",
    title: { en: "Terms" },
    steps: [
      {
        stepId: "stp_terms",
        title: { en: "Before you start" },
        items: [{ questionId: "q_terms_agreed", version: 1 }],
      },
      {
        stepId: "stp_reason",
        title: { en: "Why not?" },
        items: [{ questionId: "q_decline_reason", version: 1 }],
      },
    ],
    rules: [{ ruleId: "rul_declined", when, show: ["q_decline_reason"] }],
  };
}

const DECLINE_REASON = parseQuestionDefinition({
  type: "shortText",
  questionId: "q_decline_reason",
  label: { en: "Why not?" },
});
if (!DECLINE_REASON.ok) throw new Error("fixture question did not parse");

describe("parse refusals (ADR-36)", () => {
  it("refuses requiredTrue without required, presence staying required's job", () => {
    expect(refusalCodes({ required: false })).toContain("REQUIRED_TRUE_WITHOUT_REQUIRED");
  });

  it("refuses a noLabel, there being no No answer to label", () => {
    expect(refusalCodes({ noLabel: { en: "I do not agree" } })).toContain(
      "CONSENT_NO_LABEL_NOT_ALLOWED",
    );
  });

  it("leaves an ordinary boolean alone: no constraints object and both labels allowed", () => {
    const ordinary = parseQuestionDefinition({
      type: "boolean",
      questionId: "q_at_fault",
      label: { en: "At fault?" },
      yesLabel: { en: "Yes" },
      noLabel: { en: "No" },
    });
    expect(ordinary.ok).toBe(true);
    if (!ordinary.ok) return;
    expect(isConsentQuestion(ordinary.value)).toBe(false);
    expect(ordinary.value).not.toHaveProperty("constraints");
  });
});

describe("requiredTrue replaces required as the authorable key", () => {
  it("offers requiredTrue and not required on a consent question", () => {
    expect(authoredMessageKeys(parse())).toEqual(["requiredTrue"]);
  });

  it("offers required on an ordinary required boolean", () => {
    const ordinary = parseQuestionDefinition({
      type: "boolean",
      questionId: "q_at_fault",
      label: { en: "At fault?" },
      required: true,
    });
    if (!ordinary.ok) throw new Error("fixture did not parse");
    expect(authoredMessageKeys(ordinary.value)).toEqual(["required"]);
  });

  it("refuses a required message at publish, which can never reach a respondent", () => {
    const { errors } = publish([parse({ messages: { required: { en: "Tick it" } } })], {
      formId: "frm_consent",
      defaultLocale: "en",
      title: { en: "Terms" },
      steps: [
        {
          stepId: "stp_terms",
          title: { en: "Before you start" },
          items: [{ questionId: "q_terms_agreed", version: 1 }],
        },
      ],
      rules: [],
    });
    expect(errors.map((error) => error.code)).toEqual(["ORPHAN_MESSAGE_KEY"]);
  });
});

describe("CONSENT_LABEL_MISSING", () => {
  const form = {
    formId: "frm_consent",
    defaultLocale: "en",
    title: { en: "Terms" },
    steps: [
      {
        stepId: "stp_terms",
        title: { en: "Before you start" },
        items: [{ questionId: "q_terms_agreed", version: 1 }],
      },
    ],
    rules: [],
  };

  it("refuses a consent question with no yesLabel", () => {
    const { errors } = publish([parse({ yesLabel: undefined })], form);
    expect(errors).toHaveLength(1);
    const [error] = errors;
    expect(error?.code).toBe("CONSENT_LABEL_MISSING");
    if (error?.code !== "CONSENT_LABEL_MISSING") return;
    expect(error.path).toEqual({ question: "q_terms_agreed" });
    expect(publishErrorLocation(error)).toBe('question "q_terms_agreed"');
  });

  it("publishes once the agreement is there", () => {
    expect(publish([parse()], form).errors).toEqual([]);
  });

  it("says nothing about an ordinary boolean with no yesLabel, which falls back to the lexicon", () => {
    const ordinary = parseQuestionDefinition({
      type: "boolean",
      questionId: "q_terms_agreed",
      label: { en: "At fault?" },
      required: true,
    });
    if (!ordinary.ok) throw new Error("fixture did not parse");
    expect(publish([ordinary.value], form).errors).toEqual([]);
  });
});

describe("CONSENT_COLUMN_NOT_ALLOWED", () => {
  it("refuses a consent column and names the stacked presentation", () => {
    const { errors } = publish([parse()], stackedForm("table"));
    expect(errors).toHaveLength(1);
    const [error] = errors;
    expect(error?.code).toBe("CONSENT_COLUMN_NOT_ALLOWED");
    if (error?.code !== "CONSENT_COLUMN_NOT_ALLOWED") return;
    expect(error.path).toEqual({
      group: "grp_signatories",
      question: "q_terms_agreed",
      step: "stp_terms",
    });
    expect(error.message).toContain("stacked");
    expect(publishErrorLocation(error)).toBe(
      'column "q_terms_agreed" of group "grp_signatories" in step "stp_terms"',
    );
  });

  it.each([["stacked"], ["perInstanceStep"]])("admits the same member under %s", (presentation) => {
    expect(publish([parse()], stackedForm(presentation)).errors).toEqual([]);
  });

  it("leaves an ordinary boolean column alone, boolean being a permitted cell type", () => {
    const ordinary = parseQuestionDefinition({
      type: "boolean",
      questionId: "q_terms_agreed",
      label: { en: "At fault?" },
    });
    if (!ordinary.ok) throw new Error("fixture did not parse");
    expect(publish([ordinary.value], stackedForm("table")).errors).toEqual([]);
  });
});

describe("CONSENT_CONDITION_NEVER_MATCHES", () => {
  it("warns about equals false, which a consent answer can never be", () => {
    const { errors, warnings } = publish(
      [parse(), DECLINE_REASON.value],
      ruledForm({ op: "equals", questionId: "q_terms_agreed", value: false }),
    );
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    const [warning] = warnings;
    expect(warning?.code).toBe("CONSENT_CONDITION_NEVER_MATCHES");
    if (warning?.code !== "CONSENT_CONDITION_NEVER_MATCHES") return;
    expect(warning.path).toEqual({ rule: "rul_declined", question: "q_terms_agreed" });
    expect(publishWarningLocation(warning)).toBe(
      'question "q_terms_agreed" in rule "rul_declined"',
    );
  });

  it("reaches equals false nested inside and, or and not", () => {
    const nested = {
      op: "and",
      conditions: [
        { op: "or", conditions: [{ op: "equals", questionId: "q_terms_agreed", value: false }] },
        { op: "not", condition: { op: "answered", questionId: "q_terms_agreed" } },
      ],
    };
    const { warnings } = publish([parse(), DECLINE_REASON.value], ruledForm(nested));
    expect(warnings.map((warning) => warning.code)).toEqual(["CONSENT_CONDITION_NEVER_MATCHES"]);
  });

  it("stays quiet on equals true and on answered", () => {
    for (const when of [
      { op: "equals", questionId: "q_terms_agreed", value: true },
      { op: "answered", questionId: "q_terms_agreed" },
    ]) {
      expect(publish([parse(), DECLINE_REASON.value], ruledForm(when)).warnings).toEqual([]);
    }
  });

  it("stays quiet on equals false against an ordinary boolean, which can be false", () => {
    const ordinary = parseQuestionDefinition({
      type: "boolean",
      questionId: "q_terms_agreed",
      label: { en: "At fault?" },
    });
    if (!ordinary.ok) throw new Error("fixture did not parse");
    const { warnings } = publish(
      [ordinary.value, DECLINE_REASON.value],
      ruledForm({ op: "equals", questionId: "q_terms_agreed", value: false }),
    );
    expect(warnings).toEqual([]);
  });
});

describe("MUST_BE_TRUE", () => {
  it("refuses false with the requiredTrue constraint", () => {
    const result = validateAnswer(parse(), false);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual([
      { code: "MUST_BE_TRUE", constraint: "requiredTrue", message: CONSENT_REFUSAL_MESSAGE },
    ]);
  });

  it("accepts true", () => {
    expect(validateAnswer(parse(), true)).toEqual({ ok: true, value: true });
  });

  it("still refuses a non-boolean as an encoding error", () => {
    const result = validateAnswer(parse(), "true");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.map((error) => error.code)).toEqual(["INVALID_BOOLEAN_ANSWER"]);
  });

  it("leaves an ordinary boolean free to be false", () => {
    const ordinary = parseQuestionDefinition({
      type: "boolean",
      questionId: "q_at_fault",
      label: { en: "At fault?" },
      required: true,
    });
    if (!ordinary.ok) throw new Error("fixture did not parse");
    expect(validateAnswer(ordinary.value, false)).toEqual({ ok: true, value: false });
  });
});
