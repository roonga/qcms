import { z } from "zod";

import { compareValues, valuesEqual, type AnswerValue } from "./answer-value.js";
import { ok, type Result } from "./errors.js";
import { ComparisonId, GroupId, QuestionId } from "./ids.js";
import { LocalizedText } from "./localized-text.js";
import type { QuestionType } from "./question-definition.js";

/**
 * Comparisons between two answers (ADR-47). Narrow by decision: two questions of
 * one type, no literal operand, no combinator and no arithmetic, so the list
 * cannot become a second rule engine. Enforced in the submission sweep alone.
 */

/** The DSL's own operator names, so the engine has one comparison vocabulary. */
export const COMPARISON_OPERATORS = ["equals", "lt", "lte", "gt", "gte"] as const;

export const ComparisonOperator = z.enum(COMPARISON_OPERATORS);
export type ComparisonOperator = z.infer<typeof ComparisonOperator>;

/**
 * The side a comparison is shown against: whichever of the two comes later in
 * `order`, by first occurrence. The compiler carries the check there, publish
 * reports a locale refusal there and the API routes a failed submit there.
 */
export function laterInOrder(
  order: readonly { readonly questionId: QuestionId }[],
  left: QuestionId,
  right: QuestionId,
): QuestionId | undefined {
  const at = (questionId: QuestionId): number =>
    order.findIndex((entry) => entry.questionId === questionId);
  const leftAt = at(left);
  const rightAt = at(right);
  if (leftAt < 0 || rightAt < 0) return undefined;
  return leftAt > rightAt ? left : right;
}

/** Reads "left operator right": `q_end_date gte q_start_date`. */
export const Comparison = z.object({
  comparisonId: ComparisonId,
  left: QuestionId,
  operator: ComparisonOperator,
  right: QuestionId,
  message: LocalizedText.optional(),
});
export type Comparison = z.infer<typeof Comparison>;

/**
 * Where one side of a comparison sits: a repeating group, or outside every one.
 * Publish refuses a pair whose two sides disagree, so a comparison has one scope.
 */
export const ComparisonScope = z.union([GroupId, z.literal("form")]);
export type ComparisonScope = z.infer<typeof ComparisonScope>;

export function comparisonScopeName(scope: ComparisonScope): string {
  return scope === "form" ? "no repeating group" : `group "${scope}"`;
}

/**
 * The question types each operator admits (ADR-47): all four ordered operators on
 * `number` and `date`, and `equals` on `shortText` as well. Every other type admits
 * none, so publish refuses a comparison over it.
 */
export const COMPARISON_OPERATOR_TYPES: Readonly<
  Record<ComparisonOperator, readonly QuestionType[]>
> = {
  equals: ["shortText", "number", "date"],
  lt: ["number", "date"],
  lte: ["number", "date"],
  gt: ["number", "date"],
  gte: ["number", "date"],
};

export function isComparisonOperatorAllowed(
  operator: ComparisonOperator,
  type: QuestionType,
): boolean {
  return COMPARISON_OPERATOR_TYPES[operator].includes(type);
}

/**
 * Whether a comparison holds for two canonical answers, over the engine's one
 * comparison semantics: `valuesEqual` for `equals`, exact on the NFC string, and
 * `compareValues` for the ordered four. A pair publish would have refused comes
 * back as the `compareValues` error rather than as a failure.
 */
export function comparisonHolds(
  operator: ComparisonOperator,
  left: AnswerValue,
  right: AnswerValue,
): Result<boolean> {
  if (operator === "equals") {
    return ok(valuesEqual(left, right));
  }
  const ordering = compareValues(left, right);
  if (!ordering.ok) {
    return ordering;
  }
  switch (operator) {
    case "lt":
      return ok(ordering.value < 0);
    case "lte":
      return ok(ordering.value <= 0);
    case "gt":
      return ok(ordering.value > 0);
    default:
      return ok(ordering.value >= 0);
  }
}

export function isComparison(value: unknown): value is Comparison {
  return Comparison.safeParse(value).success;
}
