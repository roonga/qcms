import { z } from "zod";

import { AnswerValue, DateAnswerValue, isBlankAnswerValue } from "./answer-value.js";
import { comparisonHolds } from "./comparison.js";
import { isRelativeDateBound } from "./date-bound.js";
import { err, ok, type Result } from "./errors.js";
import {
  EvalError,
  evaluateRules,
  FlowState,
  type AnswerMap,
  type RosterMap,
} from "./evaluate-rules.js";
import {
  answerKey,
  answerKeyParts,
  ComparisonId,
  GroupId,
  InstanceId,
  QuestionId,
  type AnswerKey,
} from "./ids.js";
import type { FrozenSnapshot } from "./publish-error.js";
import type { QuestionDefinition } from "./question-definition.js";
import { documentOrder } from "./rule-graph.js";
import { countBounds, questionGroups, repeatGroups } from "./step.js";
import {
  suppliedToday,
  validateAnswer,
  ValidationError,
  type ValidationContext,
} from "./validate-answer.js";

// `contentHash` is the lowercase-hex SHA-256 of the UTF-8 bytes of the canonical JSON of
// the locked submission minus the hash itself, so any holder can re-derive it. That is
// `{ answers, flowState }`, plus `evaluatedOn` when a bound relative to today was judged.

/** The closed contract the submit slice returns to the portal. */
export const SubmissionErrorCode = z.enum([
  "MISSING_REQUIRED",
  "INVALID_ANSWER",
  "UNKNOWN_QUESTION",
  "FLOW_EVALUATION_FAILED",
  // A submission error rather than a validation one: an instance count is a
  // property of the roster, and `validateAnswer` is position-blind.
  "REPEAT_COUNT_OUT_OF_RANGE",
  // The snapshot holds a relative date bound and the caller passed no day, so
  // the sweep cannot judge it (ADR-45). Names no question and is not routable.
  "TODAY_NOT_SUPPLIED",
  // Two answers the form requires to agree do not (ADR-47). Names a pair of
  // questions rather than one, so it carries both ids.
  "COMPARISON_FAILED",
]);
export type SubmissionErrorCode = z.infer<typeof SubmissionErrorCode>;

const message = z.string().min(1);

/**
 * One submission failure, in document order and then by questionId for an
 * unknown id, which has no document position. A message names ids only, never
 * answer values (SECURITY_DESIGN).
 */
export const SubmissionError = z.discriminatedUnion("code", [
  // One entry per instance inside a group: required means required in each.
  z.object({
    code: z.literal("MISSING_REQUIRED"),
    message,
    questionId: QuestionId,
    instanceId: InstanceId.optional(),
  }),
  z.object({
    code: z.literal("INVALID_ANSWER"),
    message,
    questionId: QuestionId,
    instanceId: InstanceId.optional(),
    errors: z.array(ValidationError).min(1),
  }),
  z.object({
    code: z.literal("UNKNOWN_QUESTION"),
    message,
    questionId: QuestionId,
    instanceId: InstanceId.optional(),
  }),
  z.object({
    code: z.literal("REPEAT_COUNT_OUT_OF_RANGE"),
    message,
    groupId: GroupId,
    count: z.number().int().min(0),
  }),
  // Unreachable on a published snapshot, and returned rather than thrown so
  // the sweep stays total.
  z.object({ code: z.literal("FLOW_EVALUATION_FAILED"), message, cause: EvalError }),
  z.object({ code: z.literal("TODAY_NOT_SUPPLIED"), message }),
  // One entry per live instance inside a group: the check is per instance and
  // never across instances.
  z.object({
    code: z.literal("COMPARISON_FAILED"),
    message,
    comparisonId: ComparisonId,
    leftQuestionId: QuestionId,
    rightQuestionId: QuestionId,
    instanceId: InstanceId.optional(),
  }),
]);
export type SubmissionError = z.infer<typeof SubmissionError>;

/** `instanceId` is absent rather than undefined outside a group, which keeps a
 * non-repeating form's `contentHash` stable. */
export const LockedAnswer = z.object({
  questionId: QuestionId,
  instanceId: InstanceId.optional(),
  value: AnswerValue,
});
export type LockedAnswer = z.infer<typeof LockedAnswer>;

/**
 * What submit locks (§4.3): the canonical answers of visible questions only
 * (I6), the flow state they were validated under, and the hash over both.
 */
export const LockedSubmission = z.object({
  answers: z.array(LockedAnswer),
  flowState: FlowState,
  /**
   * The day the relative date bounds were judged on (ADR-45), inside the hashed
   * content. Absent rather than undefined when the snapshot holds none, which
   * keeps such a form's `contentHash` shape unchanged.
   */
  evaluatedOn: DateAnswerValue.optional(),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type LockedSubmission = z.infer<typeof LockedSubmission>;

/**
 * The canonical form the content hash is taken over: object keys sorted at
 * every depth, array order kept, `undefined` members omitted.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => canonicalJson(item === undefined ? null : item));
    return `[${items.join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
  return `{${entries.join(",")}}`;
}

/**
 * Lowercase-hex SHA-256 over the canonical form, via WebCrypto (R4). Exported
 * so a caller can re-derive and verify a stored submission's hash.
 */
export async function computeContentHash(content: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(content));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Validate and lock a submission against a published snapshot (the I9 sweep),
 * returning every error rather than the first. Having an answer means having a
 * non-blank one, and a hidden question's answer is neither validated nor locked
 * (I6), so an orphaned answer never blocks submit. Async only for WebCrypto.
 */
export async function prepareSubmission(
  snapshot: FrozenSnapshot,
  answers: AnswerMap,
  rosters?: RosterMap,
  context?: ValidationContext,
): Promise<Result<LockedSubmission, readonly SubmissionError[]>> {
  const definitions = new Map<QuestionId, QuestionDefinition>(
    snapshot.questions.map((record) => [record.questionId, record.definition]),
  );

  // Refused up front rather than per answered cell: an unanswered optional
  // question would otherwise let a snapshot with a relative bound lock silently.
  const evaluatedOn = holdsRelativeDateBound(snapshot) ? suppliedToday(context) : undefined;
  if (holdsRelativeDateBound(snapshot) && evaluatedOn === undefined) {
    return err([
      {
        code: "TODAY_NOT_SUPPLIED",
        message:
          "This form has a date bound relative to today and no usable day was supplied to judge it against",
      },
    ]);
  }

  // Judged on the question half of the key alone: an answer naming an unlisted
  // instance is a removal rather than drift, and leaves the locked set as a
  // hidden question's answer does (I6).
  const pinned = new Set(documentOrder(snapshot.definition).map((entry) => entry.questionId));
  const unknown = [...answers.keys()]
    .map((key) => answerKeyParts(key))
    .filter((parts) => !pinned.has(parts.questionId))
    .sort((left, right) => left.questionId.localeCompare(right.questionId));

  const evaluated = evaluateRules(
    snapshot,
    answers,
    (questionId) => definitions.get(questionId),
    rosters,
  );
  if (!evaluated.ok) {
    return err([
      {
        code: "FLOW_EVALUATION_FAILED",
        message: "Flow evaluation failed; the submission cannot be validated",
        cause: evaluated.error,
      },
      ...unknown.map((parts) => unknownQuestionError(parts.questionId, parts.instanceId)),
    ]);
  }
  const flowState = evaluated.value;

  const errors: SubmissionError[] = [];
  const locked: LockedAnswer[] = [];
  // The cells a comparison may read: visible, answered and individually valid,
  // which is exactly what the per-question pass locks (ADR-47).
  const accepted = new Map<AnswerKey, AnswerValue>();
  for (const { questionId, instanceId } of flowState.visible) {
    const definition = definitions.get(questionId);
    /* v8 ignore next 3 -- evaluateRules already failed UNRESOLVED_QUESTION_PIN
       for any pinned question the snapshot does not embed */
    if (definition === undefined) {
      continue;
    }
    // The same presence predicate the evaluator used, so the flow state and
    // this sweep cannot disagree about what is answered.
    const answer = answers.get(answerKey(questionId, instanceId));
    const named = instanceId === undefined ? "" : ` in instance "${instanceId}"`;
    if (answer === undefined || isBlankAnswerValue(answer)) {
      if (definition.required) {
        errors.push({
          code: "MISSING_REQUIRED",
          message: `Required question "${questionId}"${named} has no answer`,
          questionId,
          ...(instanceId === undefined ? {} : { instanceId }),
        });
      }
      continue;
    }
    // Position-blind, so a table cell validates by the same call a standalone
    // question does, which is what makes a table a presentation.
    const validated = validateAnswer(definition, answer, context);
    if (validated.ok) {
      locked.push({
        questionId,
        ...(instanceId === undefined ? {} : { instanceId }),
        value: validated.value,
      });
      accepted.set(answerKey(questionId, instanceId), validated.value);
    } else {
      errors.push({
        code: "INVALID_ANSWER",
        message: `Answer for question "${questionId}"${named} is invalid`,
        questionId,
        ...(instanceId === undefined ? {} : { instanceId }),
        errors: [...validated.error],
      });
    }
  }
  errors.push(...checkComparisons(snapshot, rosters, accepted));
  errors.push(...checkRepeatCounts(snapshot, rosters));
  errors.push(...unknown.map((parts) => unknownQuestionError(parts.questionId, parts.instanceId)));

  if (errors.length > 0) {
    return err(errors);
  }

  const content = {
    answers: locked,
    flowState,
    ...(evaluatedOn === undefined ? {} : { evaluatedOn }),
  };
  const contentHash = await computeContentHash(content);
  return ok({ ...content, contentHash });
}

// Only the pinned definitions are read, so what the lock records is a property
// of the snapshot rather than of the answers.
function holdsRelativeDateBound(snapshot: FrozenSnapshot): boolean {
  return snapshot.questions.some((record) => {
    const { definition } = record;
    if (definition.type !== "date") return false;
    const { min, max } = definition.constraints;
    return (
      (min !== undefined && isRelativeDateBound(min)) ||
      (max !== undefined && isRelativeDateBound(max))
    );
  });
}

/**
 * The comparison pass (ADR-47), after the per-question one: each comparison is
 * checked only where both sides were accepted above, and skipped otherwise -
 * absence is `required`'s concern and an invalid answer has been reported once
 * already. Inside a group it runs once per live instance, within that instance,
 * so no pairing ever crosses two instances. Publish fixes both sides in one
 * scope, so the left side's group is the comparison's.
 */
function checkComparisons(
  snapshot: FrozenSnapshot,
  rosters: RosterMap | undefined,
  accepted: ReadonlyMap<AnswerKey, AnswerValue>,
): SubmissionError[] {
  const { comparisons } = snapshot.definition;
  if (comparisons === undefined) return [];
  const groups = questionGroups(snapshot.definition.steps);
  const errors: SubmissionError[] = [];
  for (const { comparisonId, left, right, operator } of comparisons) {
    const groupId = groups.get(left);
    const instances: readonly (InstanceId | undefined)[] =
      groupId === undefined ? [undefined] : (rosters?.get(groupId) ?? []);
    for (const instanceId of instances) {
      const leftValue = accepted.get(answerKey(left, instanceId));
      const rightValue = accepted.get(answerKey(right, instanceId));
      if (leftValue === undefined || rightValue === undefined) continue;
      const held = comparisonHolds(operator, leftValue, rightValue);
      /* v8 ignore next 3 -- publish refuses a type pair `compareValues` cannot
         order, so an unorderable pair cannot reach a published snapshot */
      if (!held.ok) {
        continue;
      }
      if (held.value) continue;
      const named = instanceId === undefined ? "" : ` in instance "${instanceId}"`;
      errors.push({
        code: "COMPARISON_FAILED",
        message: `Comparison "${comparisonId}" between question "${left}" and question "${right}"${named} does not hold`,
        comparisonId,
        leftQuestionId: left,
        rightQuestionId: right,
        ...(instanceId === undefined ? {} : { instanceId }),
      });
    }
  }
  return errors;
}

// The count comes from the roster rather than the answers, an instance with no
// answer at all still being live.
function checkRepeatCounts(
  snapshot: FrozenSnapshot,
  rosters: RosterMap | undefined,
): SubmissionError[] {
  const errors: SubmissionError[] = [];
  for (const group of repeatGroups(snapshot.definition.steps)) {
    const count = rosters?.get(group.groupId)?.length ?? 0;
    const bounds = countBounds(group.count);
    if (count < bounds.min || (bounds.max !== undefined && count > bounds.max)) {
      const ceiling = bounds.max === undefined ? "no declared max" : `max ${String(bounds.max)}`;
      errors.push({
        code: "REPEAT_COUNT_OUT_OF_RANGE",
        message: `Group "${group.groupId}" has ${String(count)} live instances, outside its declared min ${String(bounds.min)} and ${ceiling}`,
        groupId: group.groupId,
        count,
      });
    }
  }
  return errors;
}

function unknownQuestionError(
  questionId: QuestionId,
  instanceId: InstanceId | undefined,
): SubmissionError {
  return {
    code: "UNKNOWN_QUESTION",
    message: `Answer references question "${questionId}", which is not in the form`,
    questionId,
    ...(instanceId === undefined ? {} : { instanceId }),
  };
}
