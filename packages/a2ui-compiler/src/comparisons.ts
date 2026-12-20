import { documentOrder } from "@roonga/qcms-core";
import type {
  Comparison,
  ComparisonOperator,
  FrozenSnapshot,
  LocalizedText,
  QuestionId,
} from "@roonga/qcms-core";

import type { TextResolver } from "./mapping.js";

/**
 * The comparison wrapper prop (ADR-47). An authored comparison message is keyed by
 * `comparisonId` and `AuthorMessagesSchema` is a fixed key set, so it cannot join
 * `messages` and travels in a QCMS-owned prop beside it (ADR-18's batch Note).
 */

/** The prop name, on the control of whichever side is later in document order. */
export const COMPARISONS_PROP = "comparisons";

/**
 * One compiled check. `role` says which side the carrying control is, so a default
 * message can read the operator from that control's end: `q_end gte q_start` and
 * `q_start lte q_end` describe one requirement and must read alike. `otherLabel`
 * carries the other question's label (Code Owner, 2026-11-30), so a default message
 * names it without the renderer reaching outside the control.
 */
export interface CompiledComparison {
  readonly comparisonId: string;
  readonly role: "left" | "right";
  readonly operator: ComparisonOperator;
  readonly otherLabel: string;
  readonly message?: string;
}

/** Keyed by the question whose control carries them, each list in definition order. */
export type CompiledComparisons = ReadonlyMap<QuestionId, readonly CompiledComparison[]>;

/**
 * Derived from the snapshot rather than carried through {@link StepResolverContext}:
 * a resolver already holds the snapshot, so the seam does not widen for this (ADR-14).
 */
export function compiledComparisons(
  snapshot: FrozenSnapshot,
  resolveText: TextResolver,
): CompiledComparisons {
  const { comparisons } = snapshot.definition;
  if (comparisons === undefined || comparisons.length === 0) {
    return new Map();
  }
  const positions = new Map<QuestionId, number>();
  documentOrder(snapshot.definition).forEach((entry, index) => {
    if (!positions.has(entry.questionId)) {
      positions.set(entry.questionId, index);
    }
  });
  const labels = new Map<QuestionId, LocalizedText>();
  for (const record of snapshot.questions) {
    if (!labels.has(record.questionId)) {
      labels.set(record.questionId, record.definition.label);
    }
  }

  const byQuestion = new Map<QuestionId, CompiledComparison[]>();
  for (const comparison of comparisons) {
    const laterIsLeft =
      positionOf(positions, comparison.left) > positionOf(positions, comparison.right);
    const carrier = laterIsLeft ? comparison.left : comparison.right;
    const other = laterIsLeft ? comparison.right : comparison.left;
    const carried = byQuestion.get(carrier) ?? [];
    carried.push(compile(comparison, laterIsLeft, labelOf(labels, other), resolveText));
    byQuestion.set(carrier, carried);
  }
  return byQuestion;
}

function compile(
  comparison: Comparison,
  laterIsLeft: boolean,
  otherLabel: LocalizedText,
  resolveText: TextResolver,
): CompiledComparison {
  const { comparisonId, operator, message } = comparison;
  return {
    comparisonId,
    role: laterIsLeft ? "left" : "right",
    operator,
    otherLabel: resolveText(otherLabel),
    ...(message === undefined ? {} : { message: resolveText(message) }),
  };
}

// Publish refuses a comparison naming a question the form does not pin, so a
// snapshot reaching here always resolves both sides (publish invariant I2).
function positionOf(positions: ReadonlyMap<QuestionId, number>, questionId: QuestionId): number {
  const position = positions.get(questionId);
  /* v8 ignore next 5 -- unreachable on a published snapshot */
  if (position === undefined) {
    throw new Error(
      `compileForm: comparison reads question "${questionId}", which the form does not pin - the snapshot is not publish-valid (COMPARISON_QUESTION_NOT_PINNED)`,
    );
  }
  return position;
}

function labelOf(
  labels: ReadonlyMap<QuestionId, LocalizedText>,
  questionId: QuestionId,
): LocalizedText {
  const label = labels.get(questionId);
  /* v8 ignore next 5 -- unreachable: the snapshot embeds every pinned version (I2) */
  if (label === undefined) {
    throw new Error(
      `compileForm: comparison reads question "${questionId}", which is not in the snapshot's questions - the snapshot is not self-contained (publish invariant I2)`,
    );
  }
  return label;
}
