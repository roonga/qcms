import { z } from "zod";

import {
  BooleanAnswerValue,
  DateAnswerValue,
  MultiChoiceAnswerValue,
  NumberAnswerValue,
  SingleChoiceAnswerValue,
  TextAnswerValue,
  type AnswerValue,
} from "./answer-value.js";
import { isRelativeDateBound, resolveDateBound, type DateBound } from "./date-bound.js";
import { err, ok, type Result } from "./errors.js";
import { hasAtMostDecimalPlaces } from "./internal/decimal-places.js";
import {
  exclusiveOptionIdOf,
  optionIdsOf,
  type QuestionDefinition,
} from "./question-definition.js";

// `code` and `params` are the contract an app words a refusal from; `message` is
// English for logs and API clients. Either may quote a constraint bound, which is
// definition content, but never the submitted value (SECURITY_DESIGN).

/**
 * The constraint that failed, with `"encoding"` for the parse stage and
 * `"today"` for a relative bound with no usable day to resolve against (ADR-45).
 */
export const ValidationConstraint = z.enum([
  "encoding",
  "minLength",
  "maxLength",
  "pattern",
  "min",
  "max",
  "integer",
  "decimalPlaces",
  "requiredTrue",
  "options",
  "minSelected",
  "maxSelected",
  "exclusive",
  "today",
]);
export type ValidationConstraint = z.infer<typeof ValidationConstraint>;

/**
 * The localization contract. The encoding stage reuses the parse codes, so a
 * value failing one schema fails with the same code everywhere.
 */
export const ValidationErrorCode = z.enum([
  "EMPTY_ANSWER_NOT_ALLOWED",
  "INVALID_TEXT_ANSWER",
  "INVALID_NUMBER_ANSWER",
  "INVALID_DATE_ANSWER",
  "INVALID_BOOLEAN_ANSWER",
  "INVALID_SINGLE_CHOICE_ANSWER",
  "INVALID_MULTI_CHOICE_ANSWER",
  "LENGTH_BELOW_MIN",
  "LENGTH_ABOVE_MAX",
  "PATTERN_MISMATCH",
  "VALUE_BELOW_MIN",
  "VALUE_ABOVE_MAX",
  "NOT_AN_INTEGER",
  "TOO_MANY_DECIMAL_PLACES",
  "MUST_BE_TRUE",
  "UNKNOWN_OPTION",
  "TOO_FEW_SELECTED",
  "TOO_MANY_SELECTED",
  "EXCLUSIVE_OPTION_COMBINED",
  "TODAY_NOT_SUPPLIED",
]);
export type ValidationErrorCode = z.infer<typeof ValidationErrorCode>;

/**
 * What a refusal's wording needs beyond its code. Present only on a code that has one:
 * `limit` for a length, count, decimal-place or number bound, `day` for a resolved date
 * bound, `optionId` for the standalone option a selection combined.
 */
export const ValidationParams = z.strictObject({
  limit: z.number().optional(),
  day: z.string().optional(),
  optionId: z.string().optional(),
});
export type ValidationParams = z.infer<typeof ValidationParams>;

export const ValidationError = z.object({
  code: ValidationErrorCode,
  constraint: ValidationConstraint,
  message: z.string().min(1),
  params: ValidationParams.optional(),
});
export type ValidationError = z.infer<typeof ValidationError>;

/**
 * One message for one state (ADR-36): an unticked consent box is absence and a
 * posted `false` is this refusal, and the portal's catalogue repeats it verbatim
 * for the first so the respondent reads the same sentence either way.
 */
export const CONSENT_REFUSAL_MESSAGE = "You must agree to continue.";

function failure(
  code: ValidationErrorCode,
  constraint: ValidationConstraint,
  message: string,
  params?: ValidationParams,
): ValidationError {
  return params === undefined
    ? { code, constraint, message }
    : { code, constraint, message, params };
}

function encodingError(question: QuestionDefinition): ValidationError {
  switch (question.type) {
    case "shortText":
    case "longText":
      return failure("INVALID_TEXT_ANSWER", "encoding", "Answer must be text");
    case "number":
      return failure("INVALID_NUMBER_ANSWER", "encoding", "Answer must be a finite number");
    case "date":
      return failure(
        "INVALID_DATE_ANSWER",
        "encoding",
        "Answer must be a real calendar date in YYYY-MM-DD form",
      );
    case "boolean":
      return failure("INVALID_BOOLEAN_ANSWER", "encoding", "Answer must be a boolean");
    case "singleChoice":
      return failure(
        "INVALID_SINGLE_CHOICE_ANSWER",
        "encoding",
        "Answer must be a single option id",
      );
    case "multiChoice":
      return failure(
        "INVALID_MULTI_CHOICE_ANSWER",
        "encoding",
        "Answer must be an array of option ids",
      );
  }
}

// Empty text and an empty selection are absence (ADR-33), refused before every caller. Never
// rewritten into a retraction. Returned alone, or `minSelected: 1` would also say "select
// at least 1". Whitespace-only text is denied presence by `isBlankAnswerValue`.
function emptyAnswerError(): ValidationError {
  return failure(
    "EMPTY_ANSWER_NOT_ALLOWED",
    "encoding",
    "An empty value is not an answer; send null to clear the answer",
  );
}

function counted(count: number, one: string, other: string): string {
  return `${String(count)} ${count === 1 ? one : other}`;
}

/**
 * A stored definition read without a parse can lack the `constraints` member the
 * schema prefaults, and such a question is unconstrained rather than an error.
 */
function constraintsOf<T extends object>(constraints: T | undefined): Partial<T> {
  return constraints ?? {};
}

/** Named, so a respondent under a group of options knows which one; one locale at launch (R7). */
function exclusiveMessage(question: QuestionDefinition, optionId: string): string {
  const option =
    question.type === "multiChoice"
      ? question.options.find((candidate) => candidate.optionId === optionId)
      : undefined;
  const label = option === undefined ? undefined : Object.values(option.label)[0];
  return label === undefined
    ? "That option has to be selected on its own"
    : `"${label}" has to be selected on its own`;
}

// Lengths count UTF-16 code units of the canonical string, the unit HTML
// `maxlength` uses, so the kernel enforces what the input shows.
function checkTextConstraints(
  value: string,
  constraints: {
    minLength?: number | undefined;
    maxLength?: number | undefined;
    pattern?: string | undefined;
  },
): ValidationError[] {
  const errors: ValidationError[] = [];
  const { minLength, maxLength, pattern } = constraints;
  if (minLength !== undefined && value.length < minLength) {
    errors.push(
      failure(
        "LENGTH_BELOW_MIN",
        "minLength",
        `Answer must be at least ${counted(minLength, "character", "characters")}`,
        { limit: minLength },
      ),
    );
  }
  if (maxLength !== undefined && value.length > maxLength) {
    errors.push(
      failure(
        "LENGTH_ABOVE_MAX",
        "maxLength",
        `Answer must be at most ${counted(maxLength, "character", "characters")}`,
        { limit: maxLength },
      ),
    );
  }
  if (pattern !== undefined && !matchesPattern(value, pattern)) {
    errors.push(
      failure("PATTERN_MISMATCH", "pattern", "Answer does not match the required format"),
    );
  }
  return errors;
}

// The `u` flag is the one the safe-pattern subset validated against, so this cannot be a
// ReDoS vector. A pattern that does not compile reports a mismatch rather than throwing.
function matchesPattern(value: string, pattern: string): boolean {
  try {
    return new RegExp(pattern, "u").test(value);
  } catch {
    return false;
  }
}

/**
 * How a bound is said. A quantity is at least or at most its bound; a date is no earlier
 * or no later than its own, which reads the same way round whether the bound was written
 * as a date or set as an interval from today.
 */
const BOUND_WORDING = {
  quantity: { below: "at least", above: "at most" },
  date: { below: "no earlier than", above: "no later than" },
} as const;

// A date compares lexicographically, which over its encoding is calendar order.
function checkBounds<T extends number | string>(
  value: T,
  min: T | undefined,
  max: T | undefined,
  paramsOf: (bound: T) => ValidationParams,
  wording: { readonly below: string; readonly above: string },
): ValidationError[] {
  const errors: ValidationError[] = [];
  if (min !== undefined && value < min) {
    errors.push(
      failure(
        "VALUE_BELOW_MIN",
        "min",
        `Answer must be ${wording.below} ${String(min)}`,
        paramsOf(min),
      ),
    );
  }
  if (max !== undefined && value > max) {
    errors.push(
      failure(
        "VALUE_ABOVE_MAX",
        "max",
        `Answer must be ${wording.above} ${String(max)}`,
        paramsOf(max),
      ),
    );
  }
  return errors;
}

/**
 * The one time-dependent input validation reads (ADR-18's amendment). The kernel
 * never reads a clock, so a relative date bound resolves only against this day.
 */
export interface ValidationContext {
  readonly today?: DateAnswerValue;
}

/**
 * The supplied day, or `undefined` when there is none to resolve a bound against.
 * `DateAnswerValue` is a branded `string` at the type level only, so a caller can
 * hand over a day that is not one; parsing it here means a malformed day refuses
 * like a missing one instead of leaving the bound unenforced.
 */
export function suppliedToday(context: ValidationContext | undefined): DateAnswerValue | undefined {
  const today = context?.today;
  if (today === undefined) return undefined;
  const parsed = DateAnswerValue.safeParse(today);
  return parsed.success ? parsed.data : undefined;
}

/** `undefined` when a relative bound has no day to resolve against. */
function resolvedDateBound(
  bound: DateBound | undefined,
  today: DateAnswerValue | undefined,
): DateAnswerValue | undefined {
  if (bound === undefined) return undefined;
  if (!isRelativeDateBound(bound)) return bound;
  return today === undefined ? undefined : resolveDateBound(bound, today);
}

function needsToday(bound: DateBound | undefined): boolean {
  return bound !== undefined && isRelativeDateBound(bound);
}

/**
 * Returns the canonical value or every failed constraint, never only the first.
 * Never throws, and never checks `required`, presence being a flow concern (I9).
 */
export function validateAnswer(
  question: QuestionDefinition,
  value: unknown,
  context?: ValidationContext,
): Result<AnswerValue, readonly ValidationError[]> {
  switch (question.type) {
    case "shortText":
    case "longText": {
      const parsed = TextAnswerValue.safeParse(value);
      if (!parsed.success) {
        return err([encodingError(question)]);
      }
      if (parsed.data === "") {
        return err([emptyAnswerError()]);
      }
      const errors = checkTextConstraints(parsed.data, constraintsOf(question.constraints));
      return errors.length > 0 ? err(errors) : ok(parsed.data);
    }
    case "number": {
      const parsed = NumberAnswerValue.safeParse(value);
      if (!parsed.success) {
        return err([encodingError(question)]);
      }
      const { min, max, integer, decimalPlaces } = constraintsOf(question.constraints);
      const errors = checkBounds(
        parsed.data,
        min,
        max,
        (limit) => ({ limit }),
        BOUND_WORDING.quantity,
      );
      if (integer === true && !Number.isInteger(parsed.data)) {
        errors.push(failure("NOT_AN_INTEGER", "integer", "Answer must be a whole number"));
      }
      if (decimalPlaces !== undefined && !hasAtMostDecimalPlaces(parsed.data, decimalPlaces)) {
        errors.push(
          failure(
            "TOO_MANY_DECIMAL_PLACES",
            "decimalPlaces",
            `Answer must have at most ${counted(decimalPlaces, "decimal place", "decimal places")}`,
            { limit: decimalPlaces },
          ),
        );
      }
      return errors.length > 0 ? err(errors) : ok(parsed.data);
    }
    case "date": {
      const parsed = DateAnswerValue.safeParse(value);
      if (!parsed.success) {
        return err([encodingError(question)]);
      }
      const { min, max } = constraintsOf(question.constraints);
      const today = suppliedToday(context);
      if (today === undefined && (needsToday(min) || needsToday(max))) {
        return err([
          failure(
            "TODAY_NOT_SUPPLIED",
            "today",
            "This question's bound is relative to today and no usable day was supplied",
          ),
        ]);
      }
      // The built-in message quotes the RESOLVED date: definition content plus
      // the day, and never the answer.
      const errors = checkBounds(
        parsed.data,
        resolvedDateBound(min, today),
        resolvedDateBound(max, today),
        (day): ValidationParams => ({ day }),
        BOUND_WORDING.date,
      );
      return errors.length > 0 ? err(errors) : ok(parsed.data);
    }
    case "boolean": {
      const parsed = BooleanAnswerValue.safeParse(value);
      if (!parsed.success) {
        return err([encodingError(question)]);
      }
      // One wording for two states: a respondent cannot tell an unticked box from a
      // posted `false`, so this reuses the portal's message for the former (ADR-36).
      if (question.constraints?.requiredTrue === true && !parsed.data) {
        return err([failure("MUST_BE_TRUE", "requiredTrue", CONSENT_REFUSAL_MESSAGE)]);
      }
      return ok(parsed.data);
    }
    case "singleChoice": {
      const parsed = SingleChoiceAnswerValue.safeParse(value);
      if (!parsed.success) {
        return err([encodingError(question)]);
      }
      if (!optionIdsOf(question).includes(parsed.data)) {
        return err([
          failure(
            "UNKNOWN_OPTION",
            "options",
            "Selected option is not one of the question's options",
          ),
        ]);
      }
      return ok(parsed.data);
    }
    case "multiChoice": {
      const parsed = MultiChoiceAnswerValue.safeParse(value);
      if (!parsed.success) {
        return err([encodingError(question)]);
      }
      if (parsed.data.length === 0) {
        return err([emptyAnswerError()]);
      }
      const errors: ValidationError[] = [];
      const known = new Set(optionIdsOf(question));
      // One error however many are unknown, and the ids are not echoed.
      if (parsed.data.some((optionId) => !known.has(optionId))) {
        errors.push(
          failure(
            "UNKNOWN_OPTION",
            "options",
            "One or more selected options are not among the question's options",
          ),
        );
      }
      const exclusiveId = exclusiveOptionIdOf(question);
      const holdsExclusive = exclusiveId !== undefined && parsed.data.includes(exclusiveId);
      if (holdsExclusive && parsed.data.length > 1) {
        errors.push(
          failure(
            "EXCLUSIVE_OPTION_COMBINED",
            "exclusive",
            exclusiveMessage(question, exclusiveId),
            { optionId: exclusiveId },
          ),
        );
      }
      /*
       * Both bounds count the ordinary ticks alone (ADR-46), combined selections included.
       * The lone standalone tick waives them outright, which the minimum needs: counting
       * its zero ordinary ticks would refuse the very answer the option exists to allow.
       */
      const ordinaryCount = parsed.data.filter((optionId) => optionId !== exclusiveId).length;
      const standsAlone = holdsExclusive && parsed.data.length === 1;
      const { minSelected, maxSelected } = standsAlone
        ? { minSelected: undefined, maxSelected: undefined }
        : constraintsOf(question.constraints);
      if (minSelected !== undefined && ordinaryCount < minSelected) {
        errors.push(
          failure(
            "TOO_FEW_SELECTED",
            "minSelected",
            `Select at least ${counted(minSelected, "option", "options")}`,
            { limit: minSelected },
          ),
        );
      }
      if (maxSelected !== undefined && ordinaryCount > maxSelected) {
        errors.push(
          failure(
            "TOO_MANY_SELECTED",
            "maxSelected",
            `Select at most ${counted(maxSelected, "option", "options")}`,
            { limit: maxSelected },
          ),
        );
      }
      return errors.length > 0 ? err(errors) : ok(parsed.data);
    }
  }
}
