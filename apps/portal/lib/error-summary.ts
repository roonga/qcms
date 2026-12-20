import type { A2UIErrors, A2UIStepDocument } from "@roonga/qcms-ui";
import type {
  ComparisonFailure,
  ComparisonOperator,
  ErrorSummaryEntry,
  ErrorSummaryText,
} from "@roonga/qcms-ui/step-errors";
import {
  comparisonFieldErrors as sharedComparisonFieldErrors,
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

const COMPARISON_KEYS: Readonly<Record<ComparisonOperator, Parameters<typeof t>[0]>> = {
  equals: "comparison.equals",
  lt: "comparison.lt",
  lte: "comparison.lte",
  gt: "comparison.gt",
  gte: "comparison.gte",
};

/** The default sentence for a refused comparison, named by the operator and the label. */
export function comparisonFieldErrors(
  document: A2UIStepDocument | null,
  failures: readonly ComparisonFailure[],
): Readonly<Record<string, string>> {
  return sharedComparisonFieldErrors(document, failures, (operator, other) =>
    t(COMPARISON_KEYS[operator], { other }),
  );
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
