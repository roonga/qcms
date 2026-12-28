import type { A2UIStepDocument } from "@roonga/qcms-ui";
import {
  authorMessageFor,
  firstAnswerRejection,
  refusedAnswerMessage,
} from "@roonga/qcms-ui/step-errors";
import type { AnswerMessages, AnswerRejection } from "@roonga/qcms-ui/step-errors";

import { CATALOG } from "./i18n/index.ts";

export { authorMessageFor, firstAnswerRejection };
export type { AnswerRejection };

const { messages } = CATALOG;

/** The engine's refusal codes in this catalog's words, as templates the renderer fills. */
export const ANSWER_MESSAGES: AnswerMessages = {
  invalid: messages["answer.invalid"],
  invalidNumber: messages["answer.invalidNumber"],
  invalidDate: messages["answer.invalidDate"],
  lengthBelowMin: messages["answer.lengthBelowMin"],
  lengthAboveMax: messages["answer.lengthAboveMax"],
  patternMismatch: messages["answer.patternMismatch"],
  valueBelowMin: messages["answer.valueBelowMin"],
  valueAboveMax: messages["answer.valueAboveMax"],
  dayBelowMin: messages["answer.dayBelowMin"],
  dayAboveMax: messages["answer.dayAboveMax"],
  notAnInteger: messages["answer.notAnInteger"],
  tooManyDecimalPlaces: messages["answer.tooManyDecimalPlaces"],
  mustBeTrue: messages["answer.mustBeTrue"],
  tooFewSelected: messages["answer.tooFewSelected"],
  tooManySelected: messages["answer.tooManySelected"],
  exclusiveCombined: messages["answer.exclusiveCombined"],
  exclusiveCombinedNamed: messages["answer.exclusiveCombinedNamed"],
};

/**
 * What a respondent reads for a refused answer the author wrote no message for. The step
 * document names a standalone option as the respondent sees it; without one it goes unnamed.
 */
export function answerMessage(
  rejection: AnswerRejection | undefined,
  document: A2UIStepDocument | null,
  field: string,
): string {
  return refusedAnswerMessage(rejection, ANSWER_MESSAGES, CATALOG.language, document, field);
}

/**
 * The envelope's shape is known in exactly one place. The BFF forwards the API's typed
 * detail verbatim and adds no meaning of its own (R2).
 */
export function errorDetailsOf(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== "object" || error === null) return undefined;
  return (error as { details?: unknown }).details;
}

/** The API's own vocabulary, forwarded verbatim and never a portal invention (R2). */
export function errorCodeOf(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}
