import { t, type MessageKey } from "../i18n/index.ts";

import type { DefinitionIssue } from "./types.ts";

// Render catalog remedies, never raw unknown API prose; retain the code only for diagnostics.

const CODE_MESSAGES: Readonly<Record<string, MessageKey>> = {
  INVALID_QUESTION_ID: "questions.error.invalidId",
  INVALID_QUESTION_DEFINITION: "questions.error.invalidDefinition",
  QUESTION_ID_MISMATCH: "questions.error.idMismatch",
  QUESTION_ID_REUSED: "questions.error.idReused",
  SLUG_TAKEN: "questions.error.slugTaken",
  QUESTION_NOT_FOUND: "questions.error.notFound",
  VERSION_NOT_FOUND: "questions.error.versionNotFound",
  VERSION_IMMUTABLE: "questions.error.versionImmutable",
  INVALID_VERSION_STATE: "questions.error.invalidVersionState",
  AGENT_PROPOSAL_DRAFT: "agent.card.note.draftMoved",
  unauthorized: "questions.error.unauthorized",
  rate_limited: "questions.error.rateLimited",
  internal: "questions.error.internal",
};

export function messageForCode(code: string): string {
  const key = CODE_MESSAGES[code];
  return key === undefined ? t("questions.error.unknown", { code }) : t(key);
}

// Unknown or cross-field paths belong in the summary; no issue may be silently dropped.
export function fieldPathOf(issue: DefinitionIssue): string | undefined {
  if (issue.path === undefined || issue.path.length === 0) return undefined;
  return issue.path.join(".");
}

export function issuesByField(
  issues: readonly DefinitionIssue[],
): ReadonlyMap<string, DefinitionIssue[]> {
  const byField = new Map<string, DefinitionIssue[]>();
  for (const issue of issues) {
    const field = fieldPathOf(issue);
    if (field === undefined) continue;
    const existing = byField.get(field);
    if (existing === undefined) byField.set(field, [issue]);
    else existing.push(issue);
  }
  return byField;
}

/**
 * Catalog wording for an engine refusal, per question type: `MIN_ABOVE_MAX` is raised for a
 * date window and for a number range alike, and the two read nothing like each other. A code
 * with no entry keeps the engine's own string, so a newer refusal is still shown.
 */
const ISSUE_CODE_MESSAGES: Readonly<Record<string, Readonly<Record<string, MessageKey>>>> = {
  MIN_ABOVE_MAX: {
    date: "questions.issue.dateMinAboveMax",
    number: "questions.issue.numberMinAboveMax",
  },
  DATE_OFFSET_AMOUNT_ZERO: { date: "questions.issue.dateOffsetZero" },
  DATE_OFFSET_ABOVE_CAP: { date: "questions.issue.dateOffsetAboveCap" },
  BOUND_EXCEEDS_DECIMAL_PLACES: { number: "questions.issue.boundExceedsDecimalPlaces" },
  DECIMAL_PLACES_WITH_INTEGER: { number: "questions.issue.decimalPlacesWithInteger" },
  MIN_LENGTH_ABOVE_MAX_LENGTH: {
    shortText: "questions.issue.minLengthAboveMaxLength",
    longText: "questions.issue.minLengthAboveMaxLength",
  },
  MIN_SELECTED_ABOVE_MAX_SELECTED: { multiChoice: "questions.issue.minSelectedAboveMaxSelected" },
  MIN_SELECTED_ABOVE_OPTION_COUNT: { multiChoice: "questions.issue.minSelectedAboveOptionCount" },
  MAX_SELECTED_ABOVE_OPTION_COUNT: { multiChoice: "questions.issue.maxSelectedAboveOptionCount" },
};

export function messageForIssue(issue: DefinitionIssue, type: string | undefined): string {
  const key = type === undefined ? undefined : ISSUE_CODE_MESSAGES[issue.code]?.[type];
  return key === undefined ? issue.message : t(key);
}

export function fieldError(
  byField: ReadonlyMap<string, DefinitionIssue[]>,
  field: string,
  type?: string,
): string | undefined {
  const issue = byField.get(field)?.[0];
  return issue === undefined ? undefined : messageForIssue(issue, type);
}

// Omit optional props rather than assigning undefined under exactOptionalPropertyTypes; keep
// errorMessage with isInvalid so React Aria marks and describes the field. ARIA only, because the
// native behaviour puts the verdict on the control's validity, blocking every later submit there.
export function fieldErrorProps(
  byField: ReadonlyMap<string, DefinitionIssue[]>,
  field: string,
  type?: string,
): { isInvalid?: boolean; errorMessage?: string; validationBehavior?: "aria" } {
  const message = fieldError(byField, field, type);
  return message === undefined
    ? {}
    : { isInvalid: true, errorMessage: message, validationBehavior: "aria" };
}

// Omit genuinely absent configuration props. Controlled value props need null rather than omission.
export function optionalProp<K extends string, V>(
  key: K,
  value: V | undefined,
): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Partial<Record<K, V>>);
}

// Keep unfamiliar error paths in the summary so newer kernel refusals remain visible in an older editor.
export function unplacedIssues(
  issues: readonly DefinitionIssue[],
  rendered: ReadonlySet<string>,
): readonly DefinitionIssue[] {
  return issues.filter((issue) => {
    const field = fieldPathOf(issue);
    return field === undefined || !rendered.has(field);
  });
}
