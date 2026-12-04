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

const OFFSET_PHRASE: Readonly<Record<string, MessageKey>> = {
  "min:before": "questions.panel.constraintFromOffsetBefore",
  "min:after": "questions.panel.constraintFromOffsetAfter",
  "max:before": "questions.panel.constraintToOffsetBefore",
  "max:after": "questions.panel.constraintToOffsetAfter",
};

export function relativeBoundDigest(bound: RelativeDateBoundView, isLower: boolean): string {
  const { offset } = bound;
  const end = isLower ? "min" : "max";
  if (offset === undefined) {
    return t(isLower ? "questions.panel.constraintFromToday" : "questions.panel.constraintToToday");
  }
  const key = OFFSET_PHRASE[`${end}:${offset.amount < 0 ? "before" : "after"}`];
  if (key === undefined) return "";
  const amount = Math.abs(offset.amount);
  const words = UNIT_INTERVAL[offset.unit];
  return t(key, { interval: tPlural(words.one, words.other, amount) });
}
