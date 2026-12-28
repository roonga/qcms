import type { A2UIErrors, A2UIStepDocument } from "@roonga/qcms-ui";
import { expandRepeatGroups } from "@roonga/qcms-ui";
import {
  authorMessageFor,
  messagesOf,
  missingOnStep,
  questionPositions,
  refusalsOnStep,
  refusedAnswerMessage,
  requiredFieldErrors,
  stepSummaryEntries,
  type AnswerMessages,
  type ErrorSummaryEntry,
  type ErrorSummaryText,
} from "@roonga/qcms-ui/step-errors";

import { CATALOG, t } from "@/lib/i18n";

import type { PreviewView, PreviewViewNarrowing } from "./preview-views.ts";
import type { PreviewFlow } from "./types.ts";

/* The preview holds back Continue and Submit on exactly what the portal holds back, from the same
   shared logic: the API's `missingRequired` and `refused` are the portal's own projections, and the
   wording and ordering are `@roonga/qcms-ui/step-errors`. */

export const SUMMARY_TEXT: ErrorSummaryText = {
  get missingRequired() {
    return t("builder.preview.validation.missingRequired");
  },
  missingRequiredNamed: (label) => t("builder.preview.validation.missingRequiredNamed", { label }),
  get consentRequired() {
    return t("builder.preview.validation.consentRequired");
  },
  positional: (position, message) =>
    t("builder.preview.validation.positional", { position, message }),
  namedCustom: (label, message) => t("builder.preview.validation.namedCustom", { label, message }),
  inInstance: (instance, message) =>
    t("builder.preview.validation.inInstance", { instance, message }),
};

const { messages } = CATALOG;

/** The engine's refusal codes in the portal's words, as templates the renderer fills. */
export const PREVIEW_ANSWER_MESSAGES: AnswerMessages = {
  invalid: messages["builder.preview.validation.invalid"],
  invalidNumber: messages["builder.preview.answer.invalidNumber"],
  invalidDate: messages["builder.preview.answer.invalidDate"],
  lengthBelowMin: messages["builder.preview.answer.lengthBelowMin"],
  lengthAboveMax: messages["builder.preview.answer.lengthAboveMax"],
  patternMismatch: messages["builder.preview.answer.patternMismatch"],
  valueBelowMin: messages["builder.preview.answer.valueBelowMin"],
  valueAboveMax: messages["builder.preview.answer.valueAboveMax"],
  dayBelowMin: messages["builder.preview.answer.dayBelowMin"],
  dayAboveMax: messages["builder.preview.answer.dayAboveMax"],
  notAnInteger: messages["builder.preview.answer.notAnInteger"],
  tooManyDecimalPlaces: messages["builder.preview.answer.tooManyDecimalPlaces"],
  mustBeTrue: messages["builder.preview.answer.mustBeTrue"],
  tooFewSelected: messages["builder.preview.answer.tooFewSelected"],
  tooManySelected: messages["builder.preview.answer.tooManySelected"],
  exclusiveCombined: messages["builder.preview.answer.exclusiveCombined"],
  exclusiveCombinedNamed: messages["builder.preview.answer.exclusiveCombinedNamed"],
};

export interface StepProblems {
  /** Inline messages for the renderer, keyed by field name. */
  readonly errors: A2UIErrors;
  readonly entries: readonly ErrorSummaryEntry[];
}

export const NO_PROBLEMS: StepProblems = { errors: {}, entries: [] };

/**
 * Hidden-by-rule questions never reach this: `visibleQuestions` is the rule-narrowed set, and only the
 * questions the shown step holds count against it.
 */
export function stepProblems(input: {
  readonly root: A2UIStepDocument["root"];
  readonly stepId: string;
  readonly flow: PreviewFlow;
  readonly rosters: Readonly<Record<string, readonly string[]>>;
  readonly view: PreviewViewNarrowing | undefined;
}): StepProblems {
  const { flow } = input;
  const document: A2UIStepDocument = {
    stepId: input.stepId,
    root: expandRepeatGroups(input.root, {
      rosters: input.rosters,
      ...(input.view === undefined ? {} : { view: input.view }),
    }),
  };
  const onStep = [...questionPositions(document, flow.visibleQuestions).keys()];
  const authored = messagesOf(document);

  const refusedHere: Record<string, string> = {};
  for (const [name, rejection] of Object.entries(flow.refused)) {
    refusedHere[name] =
      authorMessageFor(authored.get(name), rejection.constraint) ??
      refusedAnswerMessage(rejection, PREVIEW_ANSWER_MESSAGES, CATALOG.language, document, name);
  }
  const refusals = refusalsOnStep(refusedHere, onStep);
  const missing = missingOnStep(flow.missingRequired, onStep, refusals);
  const entries = stepSummaryEntries(SUMMARY_TEXT, document, refusals, missing, onStep);
  if (entries.length === 0) return NO_PROBLEMS;
  return {
    errors: { ...refusals, ...requiredFieldErrors(SUMMARY_TEXT, document, missing) },
    entries,
  };
}

export interface FormProblem extends ErrorSummaryEntry {
  /** The view the question sits on, which its summary link steps to. */
  readonly viewIndex: number;
}

/** Every step's problems, in step order and once per question, for the whole-form check a Submit makes. */
export function formProblems(input: {
  readonly views: readonly PreviewView[];
  readonly narrowings: readonly (PreviewViewNarrowing | undefined)[];
  readonly flow: PreviewFlow;
  readonly rosters: Readonly<Record<string, readonly string[]>>;
}): readonly FormProblem[] {
  const seen = new Set<string>();
  return input.views.flatMap((view, viewIndex) =>
    stepProblems({
      root: view.step.root as A2UIStepDocument["root"],
      stepId: view.step.stepId,
      flow: input.flow,
      rosters: input.rosters,
      view: input.narrowings[viewIndex],
    }).entries.flatMap((entry) => {
      if (seen.has(entry.questionId)) return [];
      seen.add(entry.questionId);
      return [{ ...entry, viewIndex }];
    }),
  );
}
