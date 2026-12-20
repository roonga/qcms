import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  PublishError,
  PublishErrorCode,
  err,
  ok,
  parseFormDefinition,
  publishErrorLocation,
  type FrozenSnapshot,
  type PublishResult,
} from "./index.js";

// Drift either way between the union's literals and the enum turns this into
// `never`, so the assignment below stops compiling.
type MutuallyAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const codesInLockstep: MutuallyAssignable<PublishError["code"], PublishErrorCode> = true;

const samples: { raw: unknown; location: string }[] = [
  {
    raw: {
      code: "DANGLING_QUESTION_REF",
      message: "Step pins a question that does not exist",
      path: { step: "stp_history", question: "q_at_fault_accident" },
    },
    location: 'question "q_at_fault_accident" in step "stp_history"',
  },
  {
    raw: {
      code: "DANGLING_QUESTION_REF",
      message: "Rule condition references a question that is not in the form",
      path: { rule: "rul_accident_followup", question: "q_at_fault_accident" },
    },
    location: 'question "q_at_fault_accident" in rule "rul_accident_followup"',
  },
  {
    raw: {
      code: "DANGLING_OPTION_REF",
      message: "Rule references an option the pinned question version does not carry",
      path: {
        rule: "rul_condition_details",
        question: "q_preexisting_conditions",
        option: "opt_gout",
      },
    },
    location:
      'option "opt_gout" of question "q_preexisting_conditions" in rule "rul_condition_details"',
  },
  {
    raw: {
      code: "DANGLING_STEP_REF",
      message: "Rule shows a step that is not in the form",
      path: { rule: "rul_accident_followup", step: "stp_gone" },
    },
    location: 'step "stp_gone" in rule "rul_accident_followup"',
  },
  {
    raw: {
      code: "UNPUBLISHED_QUESTION_PIN",
      message: "Pinned question version is not published",
      path: { step: "stp_history", question: "q_at_fault_accident", version: 3 },
    },
    location: 'question "q_at_fault_accident"@3 in step "stp_history"',
  },
  {
    raw: {
      code: "LOCALE_INCOMPLETE",
      message: "Form title is missing the default locale",
      path: { locale: "en" },
    },
    location: 'locale "en" missing on form title',
  },
  {
    raw: {
      code: "LOCALE_INCOMPLETE",
      message: "Option label is missing the default locale",
      path: { locale: "en", question: "q_coverage_level", option: "opt_basic" },
    },
    location: 'locale "en" missing on option "opt_basic" of question "q_coverage_level"',
  },
  {
    raw: {
      code: "BLANK_LOCALIZED_TEXT",
      message: "Question label is whitespace only",
      path: { locale: "en", question: "q_coverage_level" },
    },
    location: 'locale "en" blank on question "q_coverage_level"',
  },
  {
    raw: {
      code: "RULE_BACKWARD_TARGET",
      message: "Rule target does not appear after the questions its condition reads",
      path: { rule: "rul_accident_followup", target: "q_at_fault_accident" },
    },
    location: 'target "q_at_fault_accident" of rule "rul_accident_followup"',
  },
  {
    raw: {
      code: "RULE_CYCLE",
      message: "Cycle in the reads->shows graph",
      path: { rules: ["rul_a_shows_b", "rul_b_shows_a"] },
    },
    location: 'rules "rul_a_shows_b" -> "rul_b_shows_a"',
  },
  {
    raw: {
      code: "RULE_DEPTH_EXCEEDED",
      message: "Condition nesting exceeds the cap of 8",
      path: { rule: "rul_deep" },
    },
    location: 'rule "rul_deep"',
  },
  {
    raw: {
      code: "RULE_TYPE_MISMATCH",
      message: "contains is only valid against multiChoice questions",
      path: { rule: "rul_accident_followup", question: "q_at_fault_accident" },
    },
    location: 'question "q_at_fault_accident" in rule "rul_accident_followup"',
  },
  {
    raw: {
      code: "DUPLICATE_QUESTION_IN_FORM",
      message: "Question is pinned more than once",
      path: { step: "stp_lifestyle", question: "q_at_fault_accident" },
    },
    location: 'question "q_at_fault_accident" in step "stp_lifestyle"',
  },
  {
    raw: {
      code: "DUPLICATE_STEP_ID",
      message: "Duplicate stepId",
      path: { step: "stp_history" },
    },
    location: 'step "stp_history"',
  },
  {
    raw: {
      code: "ORPHAN_MESSAGE_KEY",
      message: "Question supplies a validation message for a constraint it does not carry",
      path: { question: "q_at_fault_accident", constraint: "minLength" },
    },
    location: 'validation message "minLength" of question "q_at_fault_accident"',
  },
  {
    raw: {
      code: "DUPLICATE_GROUP_ID",
      message: "Group appears more than once in the form",
      path: { group: "grp_passengers", step: "stp_history" },
    },
    location: 'group "grp_passengers" in step "stp_history"',
  },
  {
    raw: {
      code: "REPEAT_NESTING_NOT_ALLOWED",
      message: "A group may not contain a group",
      path: { group: "grp_passengers", step: "stp_history" },
    },
    location: 'group "grp_passengers" in step "stp_history"',
  },
  {
    raw: {
      code: "REPEAT_MAX_MISSING",
      message: "An open count source declares no max",
      path: { group: "grp_passengers", step: "stp_history" },
    },
    location: 'group "grp_passengers" in step "stp_history"',
  },
  {
    raw: {
      code: "REPEAT_MIN_ABOVE_MAX",
      message: "min is above max",
      path: { group: "grp_passengers", step: "stp_history" },
    },
    location: 'group "grp_passengers" in step "stp_history"',
  },
  {
    raw: {
      code: "REPEAT_COUNT_BACKWARD_REF",
      message: "The count question does not precede the group's span",
      path: { group: "grp_passengers", question: "q_accident_count" },
    },
    location: 'count question "q_accident_count" of group "grp_passengers"',
  },
  {
    raw: {
      code: "REPEAT_COUNT_NOT_A_NUMBER",
      message: "The count question is not a number question",
      path: { group: "grp_passengers", question: "q_full_name" },
    },
    location: 'count question "q_full_name" of group "grp_passengers"',
  },
  {
    raw: {
      code: "INSTANCE_LABEL_PLACEHOLDER_UNKNOWN",
      message: "The instance label carries a placeholder that is not {n}",
      path: { group: "grp_passengers", locale: "en", placeholder: "index" },
    },
    location: 'placeholder "{index}" in locale "en" of group "grp_passengers"',
  },
  {
    raw: {
      code: "RULE_TARGETS_SPAN_SCOPES",
      message: "One rule shows targets in two scopes",
      path: { rule: "rul_infant", scopes: ["grp_passengers", "form"] },
    },
    location: 'rule "rul_infant" across group "grp_passengers" and the form',
  },
  {
    raw: {
      code: "REPEAT_EVALUATION_BUDGET_EXCEEDED",
      message: "A cross-group rule costs more than the evaluator budget",
      path: { rule: "rul_infant", targetGroup: "grp_holdings", readGroup: "grp_passengers" },
    },
    location: 'rule "rul_infant" from group "grp_holdings" over group "grp_passengers"',
  },
  {
    raw: {
      code: "DANGLING_GROUP_REF",
      message: "Rule reads a group the form does not declare",
      path: { rule: "rul_infant", group: "grp_nope" },
    },
    location: 'group "grp_nope" in rule "rul_infant"',
  },
  {
    raw: {
      code: "REPEAT_OPERATOR_NESTING_NOT_ALLOWED",
      message: "A whole-group operator may not sit inside another",
      path: { rule: "rul_infant", outerGroup: "grp_passengers", innerGroup: "grp_holdings" },
    },
    location: 'group "grp_holdings" inside group "grp_passengers" in rule "rul_infant"',
  },
  {
    raw: {
      code: "RULE_READS_GROUP_WITHOUT_OPERATOR",
      message: "A bare reference to a question inside a group has no single value",
      path: { rule: "rul_infant", question: "q_passport", group: "grp_passengers" },
    },
    location: 'question "q_passport" of group "grp_passengers" in rule "rul_infant"',
  },
  {
    raw: {
      code: "REPEAT_COUNT_INSIDE_GROUP",
      message: "The count question is itself inside a repeating group",
      path: { group: "grp_holdings", question: "q_accident_count" },
    },
    location: 'count question "q_accident_count" of group "grp_holdings"',
  },
  {
    raw: {
      code: "TABLE_COLUMN_TYPE_NOT_ALLOWED",
      message: "A table column is one of five cell types; present this group as stacked instead",
      path: {
        group: "grp_holdings",
        question: "q_holding_note",
        step: "stp_holdings",
        type: "longText",
      },
    },
    location: 'column "q_holding_note" of group "grp_holdings" in step "stp_holdings"',
  },
  {
    raw: {
      code: "CONSENT_LABEL_MISSING",
      message: "The agreement itself labels the checkbox, so yesLabel is required",
      path: { question: "q_terms_agreed" },
    },
    location: 'question "q_terms_agreed"',
  },
  {
    raw: {
      code: "CONSENT_COLUMN_NOT_ALLOWED",
      message: "A table cell has no room for a notice; present this group as stacked instead",
      path: { group: "grp_holdings", question: "q_terms_agreed", step: "stp_holdings" },
    },
    location: 'column "q_terms_agreed" of group "grp_holdings" in step "stp_holdings"',
  },
  {
    raw: {
      code: "DUPLICATE_COMPARISON_ID",
      message: "Two comparisons share one id",
      path: { comparison: "cmp_cover_end_after_start" },
    },
    location: 'comparison "cmp_cover_end_after_start"',
  },
  {
    raw: {
      code: "COMPARISON_QUESTION_NOT_PINNED",
      message: "A comparison reads a question the form does not pin",
      path: { comparison: "cmp_cover_end_after_start", question: "q_cover_start" },
    },
    location: 'question "q_cover_start" in comparison "cmp_cover_end_after_start"',
  },
  {
    raw: {
      code: "COMPARISON_TYPE_MISMATCH",
      message: "A comparison reads two questions of different types",
      path: {
        comparison: "cmp_cover_end_after_start",
        left: "q_cover_end",
        right: "q_accident_count",
        leftType: "date",
        rightType: "number",
      },
    },
    location:
      'questions "q_cover_end" and "q_accident_count" in comparison "cmp_cover_end_after_start"',
  },
  {
    raw: {
      code: "COMPARISON_SELF_REFERENCE",
      message: "A comparison compares a question with itself",
      path: { comparison: "cmp_cover_end_after_start", question: "q_cover_end" },
    },
    location: 'question "q_cover_end" in comparison "cmp_cover_end_after_start"',
  },
  {
    raw: {
      code: "COMPARISON_OPERATOR_NOT_ALLOWED",
      message: "A boolean question admits no comparison operator",
      path: { comparison: "cmp_agreement_matches", operator: "gte", type: "boolean" },
    },
    location: 'operator "gte" on boolean in comparison "cmp_agreement_matches"',
  },
  {
    raw: {
      code: "COMPARISON_SPANS_SCOPES",
      message: "A comparison spans a repeating group and the form",
      path: {
        comparison: "cmp_trip_end_after_start",
        left: "q_trip_end",
        right: "q_cover_start",
        leftScope: "grp_trips",
        rightScope: "form",
      },
    },
    location:
      'comparison "cmp_trip_end_after_start" across group "grp_trips" and no repeating group',
  },
];

describe("PublishError", () => {
  it("codes and union variants stay in lockstep (compile-time)", () => {
    expect(codesInLockstep).toBe(true);
    expect(PublishErrorCode.options).toHaveLength(35);
  });

  it.each(
    samples.map((sample) => [String((sample.raw as { code: string }).code), sample] as const),
  )("%s round-trips through the schema and renders its location", (_code, sample) => {
    const parsed = PublishError.parse(sample.raw);
    expect(publishErrorLocation(parsed)).toBe(sample.location);
  });

  it("samples cover every code", () => {
    const covered = new Set(samples.map((sample) => (sample.raw as { code: string }).code));
    for (const code of PublishErrorCode.options) {
      expect(covered, `no sample covers ${code}`).toContain(code);
    }
  });

  it("rejects an unknown code", () => {
    expect(PublishError.safeParse({ code: "SOMETHING_ELSE", message: "x", path: {} }).success).toBe(
      false,
    );
  });

  it("rejects a variant whose path misses a required key or carries a wrong ID shape", () => {
    expect(
      PublishError.safeParse({
        code: "DANGLING_STEP_REF",
        message: "missing rule key",
        path: { step: "stp_gone" },
      }).success,
    ).toBe(false);
    expect(
      PublishError.safeParse({
        code: "DUPLICATE_STEP_ID",
        message: "not a step id",
        path: { step: "q_at_fault_accident" },
      }).success,
    ).toBe(false);
    expect(
      PublishError.safeParse({
        code: "DANGLING_QUESTION_REF",
        message: "empty message is rejected too",
        path: { question: "q_at_fault_accident" },
      }).success,
    ).toBe(true);
  });
});

describe("PublishResult contract", () => {
  const FIXTURES_DIR = fileURLToPath(new URL("../fixtures/", import.meta.url));
  const minimal: unknown = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, "forms", "valid", "minimal.json"), "utf8"),
  );

  it("ok carries a frozen snapshot and its warnings (implementation is task 008)", () => {
    const parsed = parseFormDefinition(minimal);
    if (!parsed.ok) {
      throw new Error("minimal fixture did not parse");
    }
    const snapshot: FrozenSnapshot = {
      definition: parsed.value,
      questions: [],
      semanticsVersion: 1,
      schemaVersion: 1,
    };
    const result: PublishResult = ok({ snapshot, warnings: [] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.snapshot.semanticsVersion).toBe(1);
      expect(result.value.snapshot.definition.formId).toBe("frm_minimal");
      expect(result.value.warnings).toEqual([]);
    }
  });

  it("err carries ALL errors, never first-only", () => {
    const errors = samples.map((sample) => PublishError.parse(sample.raw));
    const result: PublishResult = err(errors);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toHaveLength(samples.length);
      expect(new Set(result.error.map((error) => error.code)).size).toBe(
        PublishErrorCode.options.length,
      );
    }
  });
});
