import { z } from "zod";

import { DateAnswerValue, daysInMonth } from "./answer-value.js";

/**
 * A `date` question's `min` or `max`: a literal day, or today with an optional
 * signed offset in one unit (ADR-45). The kernel never reads a clock, so a
 * relative bound resolves only against a day a caller passes in.
 */

export const DATE_OFFSET_UNITS = ["days", "months", "years"] as const;

export const DateOffsetUnit = z.enum(DATE_OFFSET_UNITS);
export type DateOffsetUnit = z.infer<typeof DateOffsetUnit>;

/**
 * 200 years read three ways, which keeps every resolved bound inside the
 * four-digit year {@link DateAnswerValue} encodes.
 */
export const DATE_OFFSET_CAPS: Readonly<Record<DateOffsetUnit, number>> = {
  days: 73_050,
  months: 2_400,
  years: 200,
};

export const DateOffset = z.object({ unit: DateOffsetUnit, amount: z.number().int() }).strict();
export type DateOffset = z.infer<typeof DateOffset>;

/** One unit per bound, so no order of operations arises. */
export const RelativeDateBound = z
  .object({ relativeTo: z.literal("today"), offset: DateOffset.optional() })
  .strict();
export type RelativeDateBound = z.infer<typeof RelativeDateBound>;

export const DateBound = z.union([DateAnswerValue, RelativeDateBound]);
export type DateBound = z.infer<typeof DateBound>;

export function isRelativeDateBound(bound: DateBound): bound is RelativeDateBound {
  return typeof bound !== "string";
}

/**
 * The encoding is four-digit years, so arithmetic that would leave it clamps
 * instead of emitting an unparseable day. The offset caps put this out of reach
 * for any day a real installation can be on.
 */
const FIRST_DATE = "0001-01-01";
const LAST_DATE = "9999-12-31";

// Days from the Unix epoch, proleptic Gregorian, by the standard era-based
// civil-date algorithms: integer arithmetic only, so no runtime calendar is
// consulted.
function toDayNumber(year: number, month: number, day: number): number {
  const shifted = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(shifted / 400);
  const yearOfEra = shifted - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

function fromDayNumber(dayNumber: number): { year: number; month: number; day: number } {
  const shifted = dayNumber + 719_468;
  const era = Math.floor(shifted / 146_097);
  const dayOfEra = shifted - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36_524) -
      Math.floor(dayOfEra / 146_096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1;
  const month = monthIndex + (monthIndex < 10 ? 3 : -9);
  return { year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

function encode(year: number, month: number, day: number): DateAnswerValue {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function decode(date: DateAnswerValue): { year: number; month: number; day: number } {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

function clampYear(year: number, encoded: DateAnswerValue): DateAnswerValue {
  if (year < 1) return FIRST_DATE;
  if (year > 9999) return LAST_DATE;
  return encoded;
}

function addDays(date: DateAnswerValue, amount: number): DateAnswerValue {
  const start = decode(date);
  const target = fromDayNumber(toDayNumber(start.year, start.month, start.day) + amount);
  return clampYear(target.year, encode(target.year, target.month, target.day));
}

function addMonths(date: DateAnswerValue, amount: number): DateAnswerValue {
  const { year, month, day } = decode(date);
  const total = year * 12 + (month - 1) + amount;
  const targetYear = Math.floor(total / 12);
  const targetMonth = total - targetYear * 12 + 1;
  if (targetYear < 1 || targetYear > 9999) {
    return clampYear(targetYear, FIRST_DATE);
  }
  // The `constrain` reading ADR-45 names: a day past the target month's end takes its last day.
  return encode(targetYear, targetMonth, Math.min(day, daysInMonth(targetYear, targetMonth)));
}

/**
 * ISO proleptic Gregorian, keeping the day of the month and clamping to the last
 * valid day of the target month.
 */
export function addDateOffset(
  date: DateAnswerValue,
  unit: DateOffsetUnit,
  amount: number,
): DateAnswerValue {
  if (unit === "days") {
    return addDays(date, amount);
  }
  return addMonths(date, unit === "years" ? amount * 12 : amount);
}

/** The day a bound stands for. A literal bound ignores `today` entirely. */
export function resolveDateBound(bound: DateBound, today: DateAnswerValue): DateAnswerValue {
  if (!isRelativeDateBound(bound)) {
    return bound;
  }
  const { offset } = bound;
  return offset === undefined ? today : addDateOffset(today, offset.unit, offset.amount);
}

/** The signed offset in its own unit; 0 for a bound carrying none. */
export function dateOffsetAmount(bound: RelativeDateBound): number {
  return bound.offset?.amount ?? 0;
}
