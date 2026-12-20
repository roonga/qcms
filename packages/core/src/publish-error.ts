import { z } from "zod";

import { ComparisonOperator, ComparisonScope, comparisonScopeName } from "./comparison.js";
import type { Result } from "./errors.js";
import type { FormDefinition } from "./form-definition.js";
import { ComparisonId, GroupId, OptionId, QuestionId, RuleId, StepId } from "./ids.js";
import { LocaleCode } from "./localized-text.js";
import type { PublishWarning } from "./publish-warning.js";
import type { QuestionVersionRecord } from "./question-definition.js";
import { ValidationMessageKey } from "./validation-message.js";

/**
 * The publish error model (DOMAIN_SCHEMA §4.1). A path is a structured domain
 * location rather than positional indices, so a draft re-ordered between
 * validate and render still resolves.
 */
export const PublishErrorCode = z.enum([
  "DANGLING_QUESTION_REF",
  "DANGLING_OPTION_REF",
  "DANGLING_STEP_REF",
  "UNPUBLISHED_QUESTION_PIN",
  "LOCALE_INCOMPLETE",
  "BLANK_LOCALIZED_TEXT",
  "RULE_BACKWARD_TARGET",
  "RULE_CYCLE",
  "RULE_DEPTH_EXCEEDED",
  "RULE_TYPE_MISMATCH",
  "DUPLICATE_QUESTION_IN_FORM",
  "DUPLICATE_STEP_ID",
  "ORPHAN_MESSAGE_KEY",
  "DUPLICATE_GROUP_ID",
  "REPEAT_NESTING_NOT_ALLOWED",
  "REPEAT_MAX_MISSING",
  "REPEAT_MIN_ABOVE_MAX",
  "REPEAT_COUNT_BACKWARD_REF",
  "REPEAT_COUNT_NOT_A_NUMBER",
  "INSTANCE_LABEL_PLACEHOLDER_UNKNOWN",
  "RULE_TARGETS_SPAN_SCOPES",
  "REPEAT_EVALUATION_BUDGET_EXCEEDED",
  "DANGLING_GROUP_REF",
  "REPEAT_OPERATOR_NESTING_NOT_ALLOWED",
  "RULE_READS_GROUP_WITHOUT_OPERATOR",
  "REPEAT_COUNT_INSIDE_GROUP",
  "TABLE_COLUMN_TYPE_NOT_ALLOWED",
  "CONSENT_LABEL_MISSING",
  "CONSENT_COLUMN_NOT_ALLOWED",
  "DUPLICATE_COMPARISON_ID",
  "COMPARISON_QUESTION_NOT_PINNED",
  "COMPARISON_TYPE_MISMATCH",
  "COMPARISON_SELF_REFERENCE",
  "COMPARISON_OPERATOR_NOT_ALLOWED",
  "COMPARISON_SPANS_SCOPES",
]);
export type PublishErrorCode = z.infer<typeof PublishErrorCode>;

const message = z.string().min(1);

/** A locale gap with no step, question or option key is the form title. */
export const PublishError = z.discriminatedUnion("code", [
  z.object({
    code: z.literal("DANGLING_QUESTION_REF"),
    message,
    path: z.object({
      question: QuestionId,
      step: StepId.optional(),
      rule: RuleId.optional(),
    }),
  }),
  z.object({
    code: z.literal("DANGLING_OPTION_REF"),
    message,
    path: z.object({ rule: RuleId, question: QuestionId, option: OptionId }),
  }),
  z.object({
    code: z.literal("DANGLING_STEP_REF"),
    message,
    path: z.object({ rule: RuleId, step: StepId }),
  }),
  z.object({
    code: z.literal("UNPUBLISHED_QUESTION_PIN"),
    message,
    path: z.object({ step: StepId, question: QuestionId, version: z.number().int().positive() }),
  }),
  z.object({
    code: z.literal("LOCALE_INCOMPLETE"),
    message,
    path: z.object({
      locale: LocaleCode,
      step: StepId.optional(),
      group: GroupId.optional(),
      question: QuestionId.optional(),
      option: OptionId.optional(),
    }),
  }),
  z.object({
    code: z.literal("BLANK_LOCALIZED_TEXT"),
    message,
    path: z.object({
      locale: LocaleCode,
      step: StepId.optional(),
      group: GroupId.optional(),
      question: QuestionId.optional(),
      option: OptionId.optional(),
    }),
  }),
  z.object({
    code: z.literal("RULE_BACKWARD_TARGET"),
    message,
    path: z.object({ rule: RuleId, target: z.union([QuestionId, StepId]) }),
  }),
  z.object({
    code: z.literal("RULE_CYCLE"),
    message,
    path: z.object({ rules: z.array(RuleId).min(1) }),
  }),
  z.object({
    code: z.literal("RULE_DEPTH_EXCEEDED"),
    message,
    path: z.object({ rule: RuleId }),
  }),
  z.object({
    code: z.literal("RULE_TYPE_MISMATCH"),
    message,
    path: z.object({ rule: RuleId, question: QuestionId }),
  }),
  z.object({
    code: z.literal("DUPLICATE_QUESTION_IN_FORM"),
    message,
    path: z.object({ step: StepId, question: QuestionId }),
  }),
  z.object({
    code: z.literal("DUPLICATE_STEP_ID"),
    message,
    path: z.object({ step: StepId }),
  }),
  z.object({
    code: z.literal("ORPHAN_MESSAGE_KEY"),
    message,
    path: z.object({ question: QuestionId, constraint: ValidationMessageKey }),
  }),
  z.object({
    code: z.literal("DUPLICATE_GROUP_ID"),
    message,
    path: z.object({ group: GroupId, step: StepId }),
  }),
  // Refused at parse too; this reports a definition built without the parser.
  z.object({
    code: z.literal("REPEAT_NESTING_NOT_ALLOWED"),
    message,
    path: z.object({ group: GroupId, step: StepId }),
  }),
  z.object({
    code: z.literal("REPEAT_MAX_MISSING"),
    message,
    path: z.object({ group: GroupId, step: StepId }),
  }),
  z.object({
    code: z.literal("REPEAT_MIN_ABOVE_MAX"),
    message,
    path: z.object({ group: GroupId, step: StepId }),
  }),
  z.object({
    code: z.literal("REPEAT_COUNT_BACKWARD_REF"),
    message,
    path: z.object({ group: GroupId, question: QuestionId }),
  }),
  z.object({
    code: z.literal("REPEAT_COUNT_NOT_A_NUMBER"),
    message,
    path: z.object({ group: GroupId, question: QuestionId }),
  }),
  z.object({
    code: z.literal("INSTANCE_LABEL_PLACEHOLDER_UNKNOWN"),
    message,
    path: z.object({ group: GroupId, locale: LocaleCode, placeholder: z.string() }),
  }),
  // `"form"` is the scope of every target outside a group, step targets too.
  z.object({
    code: z.literal("RULE_TARGETS_SPAN_SCOPES"),
    message,
    path: z.object({
      rule: RuleId,
      scopes: z.array(z.union([GroupId, z.literal("form")])).min(2),
    }),
  }),
  z.object({
    code: z.literal("REPEAT_EVALUATION_BUDGET_EXCEEDED"),
    message,
    path: z.object({ rule: RuleId, targetGroup: GroupId, readGroup: GroupId }),
  }),
  z.object({
    code: z.literal("DANGLING_GROUP_REF"),
    message,
    path: z.object({ rule: RuleId, group: GroupId }),
  }),
  z.object({
    code: z.literal("REPEAT_OPERATOR_NESTING_NOT_ALLOWED"),
    message,
    path: z.object({ rule: RuleId, outerGroup: GroupId, innerGroup: GroupId }),
  }),
  z.object({
    code: z.literal("RULE_READS_GROUP_WITHOUT_OPERATOR"),
    message,
    path: z.object({ rule: RuleId, question: QuestionId, group: GroupId }),
  }),
  z.object({
    code: z.literal("REPEAT_COUNT_INSIDE_GROUP"),
    message,
    path: z.object({ group: GroupId, question: QuestionId }),
  }),
  // `type` is on the path so the admin can name the refused type without
  // re-resolving the pin.
  z.object({
    code: z.literal("TABLE_COLUMN_TYPE_NOT_ALLOWED"),
    message,
    path: z.object({
      group: GroupId,
      question: QuestionId,
      step: StepId,
      type: z.string().min(1),
    }),
  }),
  z.object({
    code: z.literal("CONSENT_LABEL_MISSING"),
    message,
    path: z.object({ question: QuestionId }),
  }),
  z.object({
    code: z.literal("CONSENT_COLUMN_NOT_ALLOWED"),
    message,
    path: z.object({ group: GroupId, question: QuestionId, step: StepId }),
  }),
  z.object({
    code: z.literal("DUPLICATE_COMPARISON_ID"),
    message,
    path: z.object({ comparison: ComparisonId }),
  }),
  z.object({
    code: z.literal("COMPARISON_QUESTION_NOT_PINNED"),
    message,
    path: z.object({ comparison: ComparisonId, question: QuestionId }),
  }),
  // Both types travel on the path, as a refused table column's does, so the
  // builder names them without re-resolving either pin.
  z.object({
    code: z.literal("COMPARISON_TYPE_MISMATCH"),
    message,
    path: z.object({
      comparison: ComparisonId,
      left: QuestionId,
      right: QuestionId,
      leftType: z.string().min(1),
      rightType: z.string().min(1),
    }),
  }),
  z.object({
    code: z.literal("COMPARISON_SELF_REFERENCE"),
    message,
    path: z.object({ comparison: ComparisonId, question: QuestionId }),
  }),
  z.object({
    code: z.literal("COMPARISON_OPERATOR_NOT_ALLOWED"),
    message,
    path: z.object({
      comparison: ComparisonId,
      operator: ComparisonOperator,
      type: z.string().min(1),
    }),
  }),
  // One scope each rather than a set: which side sits where is what the author
  // has to change, and the pair is ordered.
  z.object({
    code: z.literal("COMPARISON_SPANS_SCOPES"),
    message,
    path: z.object({
      comparison: ComparisonId,
      left: QuestionId,
      right: QuestionId,
      leftScope: ComparisonScope,
      rightScope: ComparisonScope,
    }),
  }),
]);
export type PublishError = z.infer<typeof PublishError>;

export type PublishErrorOf<C extends PublishErrorCode> = Extract<PublishError, { code: C }>;

/**
 * What a successful publish freezes: the definition plus the version each pin
 * resolved to, so the snapshot is self-contained (R1), stamped with the versions
 * it was validated under. Compiled A2UI is attached outside core.
 */
export type FrozenSnapshot = {
  readonly definition: FormDefinition;
  /** One per distinct pin, in document order. */
  readonly questions: readonly QuestionVersionRecord[];
  readonly semanticsVersion: number;
  readonly schemaVersion: number;
};

/**
 * Warnings ride the success branch rather than a channel of their own: one did
 * not stop the publish, so a result carrying warnings carries a snapshot.
 */
export type PublishOutcome = {
  readonly snapshot: FrozenSnapshot;
  readonly warnings: readonly PublishWarning[];
};

/** Atomic, and on failure every publish error rather than the first. */
export type PublishResult = Result<PublishOutcome, readonly PublishError[]>;

/* v8 ignore next 3 -- compile-time never-exhaustiveness guard; unreachable */
function assertNeverPublishError(error: never): never {
  throw new Error(`Unhandled publish error code: ${String((error as { code?: unknown }).code)}`);
}

function textSite(path: {
  readonly step?: StepId | undefined;
  readonly group?: GroupId | undefined;
  readonly question?: QuestionId | undefined;
  readonly option?: OptionId | undefined;
}): string {
  if (path.option !== undefined && path.question !== undefined) {
    return `option "${path.option}" of question "${path.question}"`;
  }
  if (path.question !== undefined) return `question "${path.question}"`;
  if (path.group !== undefined) return `group "${path.group}"`;
  if (path.step !== undefined) return `step "${path.step}"`;
  return "form title";
}

/** Exhaustive, so adding a code without a location here is a build error. */
export function publishErrorLocation(error: PublishError): string {
  switch (error.code) {
    case "DANGLING_QUESTION_REF": {
      let via = "";
      if (error.path.step !== undefined) {
        via = ` in step "${error.path.step}"`;
      } else if (error.path.rule !== undefined) {
        via = ` in rule "${error.path.rule}"`;
      }
      return `question "${error.path.question}"${via}`;
    }
    case "DANGLING_OPTION_REF":
      return `option "${error.path.option}" of question "${error.path.question}" in rule "${error.path.rule}"`;
    case "DANGLING_STEP_REF":
      return `step "${error.path.step}" in rule "${error.path.rule}"`;
    case "UNPUBLISHED_QUESTION_PIN":
      return `question "${error.path.question}"@${String(error.path.version)} in step "${error.path.step}"`;
    case "LOCALE_INCOMPLETE":
      return `locale "${error.path.locale}" missing on ${textSite(error.path)}`;
    case "BLANK_LOCALIZED_TEXT":
      return `locale "${error.path.locale}" blank on ${textSite(error.path)}`;
    case "RULE_BACKWARD_TARGET":
      return `target "${error.path.target}" of rule "${error.path.rule}"`;
    case "RULE_CYCLE": {
      const quotedRules = error.path.rules.map((rule) => `"${rule}"`).join(" -> ");
      return `rules ${quotedRules}`;
    }
    case "RULE_DEPTH_EXCEEDED":
      return `rule "${error.path.rule}"`;
    case "RULE_TYPE_MISMATCH":
      return `question "${error.path.question}" in rule "${error.path.rule}"`;
    case "DUPLICATE_QUESTION_IN_FORM":
      return `question "${error.path.question}" in step "${error.path.step}"`;
    case "DUPLICATE_STEP_ID":
      return `step "${error.path.step}"`;
    case "ORPHAN_MESSAGE_KEY":
      return `validation message "${error.path.constraint}" of question "${error.path.question}"`;
    case "DUPLICATE_GROUP_ID":
    case "REPEAT_NESTING_NOT_ALLOWED":
    case "REPEAT_MAX_MISSING":
    case "REPEAT_MIN_ABOVE_MAX":
      return `group "${error.path.group}" in step "${error.path.step}"`;
    case "REPEAT_COUNT_BACKWARD_REF":
    case "REPEAT_COUNT_NOT_A_NUMBER":
    case "REPEAT_COUNT_INSIDE_GROUP":
      return `count question "${error.path.question}" of group "${error.path.group}"`;
    case "INSTANCE_LABEL_PLACEHOLDER_UNKNOWN":
      return `placeholder "{${error.path.placeholder}}" in locale "${error.path.locale}" of group "${error.path.group}"`;
    case "RULE_TARGETS_SPAN_SCOPES": {
      const named = error.path.scopes.map((scope) =>
        scope === "form" ? "the form" : `group "${scope}"`,
      );
      return `rule "${error.path.rule}" across ${named.join(" and ")}`;
    }
    case "DUPLICATE_COMPARISON_ID":
      return `comparison "${error.path.comparison}"`;
    case "COMPARISON_QUESTION_NOT_PINNED":
    case "COMPARISON_SELF_REFERENCE":
      return `question "${error.path.question}" in comparison "${error.path.comparison}"`;
    case "COMPARISON_TYPE_MISMATCH":
      return `questions "${error.path.left}" and "${error.path.right}" in comparison "${error.path.comparison}"`;
    case "COMPARISON_OPERATOR_NOT_ALLOWED":
      return `operator "${error.path.operator}" on ${error.path.type} in comparison "${error.path.comparison}"`;
    case "COMPARISON_SPANS_SCOPES":
      return `comparison "${error.path.comparison}" across ${comparisonScopeName(error.path.leftScope)} and ${comparisonScopeName(error.path.rightScope)}`;
    case "REPEAT_EVALUATION_BUDGET_EXCEEDED":
      return `rule "${error.path.rule}" from group "${error.path.targetGroup}" over group "${error.path.readGroup}"`;
    case "DANGLING_GROUP_REF":
      return `group "${error.path.group}" in rule "${error.path.rule}"`;
    case "REPEAT_OPERATOR_NESTING_NOT_ALLOWED":
      return `group "${error.path.innerGroup}" inside group "${error.path.outerGroup}" in rule "${error.path.rule}"`;
    case "RULE_READS_GROUP_WITHOUT_OPERATOR":
      return `question "${error.path.question}" of group "${error.path.group}" in rule "${error.path.rule}"`;
    case "TABLE_COLUMN_TYPE_NOT_ALLOWED":
    case "CONSENT_COLUMN_NOT_ALLOWED":
      return `column "${error.path.question}" of group "${error.path.group}" in step "${error.path.step}"`;
    case "CONSENT_LABEL_MISSING":
      return `question "${error.path.question}"`;
    /* v8 ignore next 2 -- unreachable by construction */
    default:
      return assertNeverPublishError(error);
  }
}
