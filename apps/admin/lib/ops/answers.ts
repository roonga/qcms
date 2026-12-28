/** Render canonical stored values structurally; unresolved choice IDs stay IDs rather than guessed labels. */

import { t } from "../i18n/index.ts";
import { DEFAULT_LOCALE, formatDay } from "../i18n/format.ts";
import type { AnswerFormat, QuestionPin } from "./labels.ts";
import { orderedAnswerKeys } from "./labels.ts";

const MULTI_SEPARATOR = "; ";
const INSTANCE_SEPARATOR = " | ";
const INSTANCE_ID = "instance_id";

/** One repeating-group instance as its answers in stored order, without the instance id. */
function instanceText(instance: Readonly<Record<string, unknown>>): string {
  return Object.entries(instance)
    .filter(([key]) => key !== INSTANCE_ID)
    .map(([, answer]) => answerText(answer))
    .filter((text): text is string => text !== null)
    .join(", ");
}

function isInstance(entry: unknown): entry is Readonly<Record<string, unknown>> {
  return typeof entry === "object" && entry !== null && !Array.isArray(entry);
}

/** Null means no answer; an answered empty string is distinct and must not render the same way. */
export function answerText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    if (value.every(isInstance)) return value.map(instanceText).join(INSTANCE_SEPARATOR);
    return value.map((entry) => String(entry)).join(MULTI_SEPARATOR);
  }

  return JSON.stringify(value);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * Read a stored value through its pinned version: an option's label with its stored id beside it,
 * the version's yes and no wording, and a date as a day. An id the version does not know stays an id.
 */
export function labelledAnswerText(
  value: unknown,
  format: AnswerFormat | undefined,
  locale: string = DEFAULT_LOCALE,
  optionIds: "beside" | "omitted" = "beside",
): string | null {
  if (format === undefined) return answerText(value);
  if (typeof value === "boolean") {
    if (value) return format.yes ?? t("questions.booleanLabel.defaultYes");
    return format.no ?? t("questions.booleanLabel.defaultNo");
  }
  if (format.type === "date" && typeof value === "string" && DAY.test(value)) {
    return formatDay(`${value}T00:00:00.000Z`, { locale, timeZone: "UTC" }, value);
  }
  if (format.options.size > 0) {
    const option = (entry: unknown): string => {
      const id = String(entry);
      const label = format.options.get(id);
      if (label === undefined) return id;
      return optionIds === "omitted" ? label : t("ops.detail.optionValue", { label, optionId: id });
    };
    if (typeof value === "string") return option(value);
    if (Array.isArray(value))
      return value.length === 0 ? null : value.map(option).join(MULTI_SEPARATOR);
  }
  return answerText(value);
}

/** Two preview entries are a privacy budget, not a layout limit. Full response reading belongs to the authorized, audited detail screen. */
export const PREVIEW_ENTRIES = 2;

/** Clip before markup and never add a full-value tooltip; otherwise the privacy budget would be cosmetic. */
export const PREVIEW_VALUE_CHARS = 24;

export interface PreviewEntry {
  readonly questionId: string;
  /** The pinned version's label; the stored question ID when the row's version is not resolved. */
  readonly caption: string;

  readonly value: string;

  readonly clipped: boolean;
}

export interface AnswerPreview {
  readonly entries: readonly PreviewEntry[];

  readonly hidden: number;
}

/** What the version a row was answered against says its answers mean. */
export interface PreviewLabels {
  readonly pins: readonly QuestionPin[];
  readonly labels: ReadonlyMap<string, string>;
  readonly formats: ReadonlyMap<string, AnswerFormat>;
}

/** The questions a row's preview shows: the first answered ones in document order, or ID order without pins. */
export function previewQuestionIds(
  answers: Readonly<Record<string, unknown>>,
  pins: readonly QuestionPin[] = [],
): readonly string[] {
  return orderedAnswerKeys(answers, pins)
    .filter((questionId) => answerText(answers[questionId]) !== null)
    .slice(0, PREVIEW_ENTRIES);
}

/** Skip non-answers rather than spending preview privacy budget on blanks. */
export function answerPreview(
  answers: Readonly<Record<string, unknown>>,
  resolved?: PreviewLabels,
  locale: string = DEFAULT_LOCALE,
): AnswerPreview {
  const entries: PreviewEntry[] = [];
  let answered = 0;
  for (const questionId of orderedAnswerKeys(answers, resolved?.pins ?? [])) {
    const value = answers[questionId];
    if (answerText(value) === null) continue;
    answered += 1;
    if (entries.length >= PREVIEW_ENTRIES) continue;
    const text =
      labelledAnswerText(value, resolved?.formats.get(questionId), locale, "omitted") ?? "";
    entries.push({
      questionId,
      caption: resolved?.labels.get(questionId) ?? questionId,
      value: text.slice(0, PREVIEW_VALUE_CHARS),
      clipped: text.length > PREVIEW_VALUE_CHARS,
    });
  }
  return { entries, hidden: answered - entries.length };
}

/** Keep every separator and clipping marker in catalog templates so localization never depends on component punctuation. */
export function answerPreviewText(
  answers: Readonly<Record<string, unknown>>,
  resolved?: PreviewLabels,
  locale: string = DEFAULT_LOCALE,
): string {
  const { entries, hidden } = answerPreview(answers, resolved, locale);
  if (entries.length === 0) return t("ops.responses.preview.none");

  const parts = entries.map((entry) =>
    t("ops.responses.preview.pair", {
      question: entry.caption,
      value: entry.clipped
        ? t("ops.responses.preview.clipped", { value: entry.value })
        : entry.value,
    }),
  );
  if (hidden > 0) parts.push(t("ops.responses.preview.more"));
  return parts.join(t("ops.responses.preview.separator"));
}
