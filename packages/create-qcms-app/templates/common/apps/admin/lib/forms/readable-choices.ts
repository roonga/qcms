import { t } from "../i18n/index.ts";
import { textOf } from "../questions/definition.ts";

import type { ReadState } from "../read-state.ts";

import { draftDocumentOrder } from "./draft.ts";
import type { DraftForm, PinnableQuestion } from "./types.ts";

/** A stored ID and the words an author reads for it. */
export interface NamedChoice {
  readonly value: string;
  readonly label: string;
}

/** The pinned version's options by their own labels; an option with no label keeps its ID. */
export function pinnedOptionChoices(
  question: PinnableQuestion | undefined,
  version: number,
  locale: string,
): readonly NamedChoice[] {
  const pinned = question?.versions.find((entry) => entry.version === version);
  const options = pinned?.definition.options ?? [];
  const labels = options.map((option) => {
    const label = textOf(option.label, locale).trim();
    return label === "" ? option.optionId : label;
  });
  const repeated = repeatsOf(labels);
  return options.map((option, at) => {
    const label = labels[at] ?? option.optionId;
    return {
      value: option.optionId,
      label: repeated.has(label)
        ? t("forms.operand.optionAt", { option: label, position: at + 1 })
        : label,
    };
  });
}

/**
 * The form's questions in document order, named by the pinned version's wording. Repeated wording
 * adds the step's title, or the step and question numbers where the title does not tell them apart.
 */
export function pinnedQuestionChoices(
  draft: DraftForm,
  library: ReadState<readonly PinnableQuestion[]>,
): readonly NamedChoice[] {
  const order = draftDocumentOrder(draft);
  const wordings = order.map((entry) =>
    questionWording(draft, library, entry.questionId, entry.version),
  );
  const repeatedWording = repeatsOf(wordings);
  const inStep = order.map((entry, at) => {
    const step = stepTitle(draft, entry.stepId);
    return step === ""
      ? undefined
      : t("forms.rule.questionInStep", { question: wordings[at] ?? entry.questionId, step });
  });
  const repeatedInStep = repeatsOf(
    inStep.flatMap((label, at) =>
      label !== undefined && repeatedWording.has(wordings[at] ?? "") ? [label] : [],
    ),
  );

  return order.map((entry, at) => {
    const wording = wordings[at] ?? entry.questionId;
    const stepQualified = inStep[at];
    if (!repeatedWording.has(wording)) return { value: entry.questionId, label: wording };
    if (stepQualified !== undefined && !repeatedInStep.has(stepQualified)) {
      return { value: entry.questionId, label: stepQualified };
    }
    const stepIndex = draft.steps.findIndex((step) => step.stepId === entry.stepId);
    const place = order.slice(0, at + 1).filter((other) => other.stepId === entry.stepId).length;
    return {
      value: entry.questionId,
      label: t("forms.rule.questionAt", {
        question: wording,
        step: stepIndex + 1,
        position: place,
      }),
    };
  });
}

function questionWording(
  draft: DraftForm,
  library: ReadState<readonly PinnableQuestion[]>,
  questionId: string,
  version: number,
): string {
  const question = library.ok
    ? library.data.find((entry) => entry.questionId === questionId)
    : undefined;
  const pinned = question?.versions.find((entry) => entry.version === version);
  const label = textOf(
    pinned?.definition.label ?? question?.label ?? undefined,
    draft.defaultLocale,
  ).trim();
  return label === "" ? questionId : label;
}

function stepTitle(draft: DraftForm, stepId: string): string {
  const step = draft.steps.find((candidate) => candidate.stepId === stepId);
  return step === undefined ? "" : textOf(step.title, draft.defaultLocale).trim();
}

function repeatsOf(labels: readonly string[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const label of labels) {
    if (seen.has(label)) repeated.add(label);
    seen.add(label);
  }
  return repeated;
}
