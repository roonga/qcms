import { t, tPlural, type MessageKey } from "../i18n/en.ts";

import {
  isRelativeDateBoundView,
  type DateOffsetUnit,
  type DateOffsetView,
  type RelativeDateBoundView,
} from "./types.ts";

// Mirror the kernel's caps so the editor cannot offer an interval the API will refuse.
export const DATE_OFFSET_CAPS: Readonly<Record<DateOffsetUnit, number>> = {
  days: 73_050,
  months: 2_400,
  years: 200,
};

export const DATE_BOUND_MODES = ["none", "fixed", "today", "offset"] as const;

export type DateBoundMode = (typeof DATE_BOUND_MODES)[number];

export function dateBoundMode(value: unknown): DateBoundMode {
  if (isRelativeDateBoundView(value)) return value.offset === undefined ? "today" : "offset";
  return typeof value === "string" && value !== "" ? "fixed" : "none";
}

export function relativeBoundOf(value: unknown): RelativeDateBoundView | undefined {
  return isRelativeDateBoundView(value) ? value : undefined;
}

export function fixedBoundOf(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

export interface OffsetDraft {
  readonly unit: DateOffsetUnit;
  readonly magnitude: number;
  readonly direction: "before" | "after";
}

export function offsetDraftOf(value: unknown): OffsetDraft {
  const offset = relativeBoundOf(value)?.offset;
  if (offset === undefined) return { unit: "years", magnitude: 1, direction: "before" };
  return {
    unit: offset.unit,
    magnitude: Math.abs(offset.amount),
    direction: offset.amount < 0 ? "before" : "after",
  };
}

// An amount of zero is the same bound as today itself, which the kernel refuses as an interval.
export function offsetFromDraft(draft: OffsetDraft): DateOffsetView | undefined {
  if (!Number.isFinite(draft.magnitude)) return undefined;
  const magnitude = Math.trunc(draft.magnitude);
  if (magnitude <= 0) return undefined;
  return {
    unit: draft.unit,
    amount: draft.direction === "before" ? -magnitude : magnitude,
  };
}

const UNIT_INTERVAL: Readonly<Record<DateOffsetUnit, { one: MessageKey; other: MessageKey }>> = {
  days: {
    one: "questions.panel.constraintUnitDays.one",
    other: "questions.panel.constraintUnitDays.other",
  },
  months: {
    one: "questions.panel.constraintUnitMonths.one",
    other: "questions.panel.constraintUnitMonths.other",
  },
  years: {
    one: "questions.panel.constraintUnitYears.one",
    other: "questions.panel.constraintUnitYears.other",
  },
};

/**
 * The bound on its own, with no `from` or `to`: "today", or "90 days before today".
 * The authored-message placeholder reads one of these, so it is a key of its own rather
 * than a digest with its preposition cut back off.
 */
export function relativeBoundPhrase(bound: RelativeDateBoundView): string {
  const { offset } = bound;
  if (offset === undefined) return t("questions.panel.constraintBoundToday");
  const words = UNIT_INTERVAL[offset.unit];
  const interval = tPlural(words.one, words.other, Math.abs(offset.amount));
  return t(
    offset.amount < 0
      ? "questions.panel.constraintBoundBefore"
      : "questions.panel.constraintBoundAfter",
    { interval },
  );
}

export function relativeBoundDigest(bound: RelativeDateBoundView, isLower: boolean): string {
  return t(isLower ? "questions.panel.constraintFrom" : "questions.panel.constraintTo", {
    value: relativeBoundPhrase(bound),
  });
}

/** A frozen version's relative bounds as authored, never as a day: "from 1 year before today to today". */
export function relativeBoundsAsWritten(bounds: {
  readonly min?: RelativeDateBoundView | undefined;
  readonly max?: RelativeDateBoundView | undefined;
}): string | undefined {
  const parts = [
    ...(bounds.min === undefined ? [] : [relativeBoundDigest(bounds.min, true)]),
    ...(bounds.max === undefined ? [] : [relativeBoundDigest(bounds.max, false)]),
  ];
  return parts.length === 0
    ? undefined
    : t("forms.history.dateBoundsAsWritten", { bounds: parts.join(" ") });
}
