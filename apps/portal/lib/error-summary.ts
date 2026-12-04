import type { A2UIErrors, A2UIStepDocument } from "@roonga/qcms-ui";
import type { ErrorSummaryEntry, ErrorSummaryText } from "@roonga/qcms-ui/step-errors";
import {
  errorSummaryEntries as sharedErrorSummaryEntries,
  missingOnStep,
  missingRequiredEntries as sharedMissingRequiredEntries,
  orderedEntries,
  refusalsOnStep,
  requiredFieldErrors as sharedRequiredFieldErrors,
  stepSummaryEntries as sharedStepSummaryEntries,
} from "@roonga/qcms-ui/step-errors";

import { t } from "./i18n/en";

export type { ErrorSummaryEntry };
export { missingOnStep, orderedEntries, refusalsOnStep };

const TEXT: ErrorSummaryText = {
  missingRequired: t("errorSummary.missingRequired"),
  missingRequiredNamed: (label) => t("errorSummary.missingRequiredNamed", { label }),
  consentRequired: t("errorSummary.consentRequired"),
  positional: (position, message) => t("errorSummary.positional", { position, message }),
  namedCustom: (label, message) => t("errorSummary.namedCustom", { label, message }),
  inInstance: (instance, message) => t("errorSummary.inInstance", { instance, message }),
};

export function missingRequiredEntries(
  document: A2UIStepDocument | null,
  missing: readonly string[],
  visibleQuestions: readonly string[],
): readonly ErrorSummaryEntry[] {
  return sharedMissingRequiredEntries(TEXT, document, missing, visibleQuestions);
}

export function errorSummaryEntries(
  document: A2UIStepDocument | null,
  errors: A2UIErrors,
  visibleQuestions: readonly string[],
): readonly ErrorSummaryEntry[] {
  return sharedErrorSummaryEntries(TEXT, document, errors, visibleQuestions);
}

export function requiredFieldErrors(
  document: A2UIStepDocument | null,
  missing: readonly string[],
): Readonly<Record<string, string>> {
  return sharedRequiredFieldErrors(TEXT, document, missing);
}

export function stepSummaryEntries(
  document: A2UIStepDocument | null,
  refused: A2UIErrors,
  missing: readonly string[],
  visibleQuestions: readonly string[],
): readonly ErrorSummaryEntry[] {
  return sharedStepSummaryEntries(TEXT, document, refused, missing, visibleQuestions);
}
