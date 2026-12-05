import { z } from "zod";

import {
  DateBound,
  DATE_OFFSET_CAPS,
  dateOffsetAmount,
  isRelativeDateBound,
  type RelativeDateBound,
} from "./date-bound.js";
import { QcmsError, err, ok, type Result } from "./errors.js";
import { OptionId, QuestionId } from "./ids.js";
import { addCodedIssue as addSharedCodedIssue, toCodedErrors } from "./internal/coded-issues.js";
import { hasAtMostDecimalPlaces } from "./internal/decimal-places.js";
import { LocalizedText } from "./localized-text.js";
import { checkSafePattern } from "./safe-pattern.js";
import {
  ValidationMessages,
  VALIDATION_MESSAGE_KEYS,
  type ValidationMessageKey,
} from "./validation-message.js";

/** A parse failure carries every issue, never only the first (CONTRIBUTING). */
export const QuestionDefinitionErrorCode = z.enum([
  "INVALID_QUESTION_DEFINITION",
  "INVALID_QUESTION_VERSION_RECORD",
  "PATTERN_INVALID",
  "PATTERN_UNSUPPORTED",
  "MIN_LENGTH_ABOVE_MAX_LENGTH",
  "MIN_ABOVE_MAX",
  "DECIMAL_PLACES_WITH_INTEGER",
  "BOUND_EXCEEDS_DECIMAL_PLACES",
  "MIN_SELECTED_ABOVE_MAX_SELECTED",
  "MIN_SELECTED_ABOVE_OPTION_COUNT",
  "MAX_SELECTED_ABOVE_OPTION_COUNT",
  "DUPLICATE_OPTION_ID",
  "OPTION_LABEL_EMPTY",
  "DATE_OFFSET_AMOUNT_ZERO",
  "DATE_OFFSET_ABOVE_CAP",
  "REQUIRED_TRUE_WITHOUT_REQUIRED",
  "CONSENT_NO_LABEL_NOT_ALLOWED",
  "EXCLUSIVE_OPTION_NOT_ALLOWED",
  "MULTIPLE_EXCLUSIVE_OPTIONS",
]);
export type QuestionDefinitionErrorCode = z.infer<typeof QuestionDefinitionErrorCode>;

export const QuestionDefinitionError = QcmsError.extend({ code: QuestionDefinitionErrorCode });
export type QuestionDefinitionError = z.infer<typeof QuestionDefinitionError>;

type IssuePath = readonly (string | number)[];

// Narrowed to this module's codes, so a typo is a compile error.
function addCodedIssue(
  ctx: z.core.$RefinementCtx,
  code: QuestionDefinitionErrorCode,
  message: string,
  path: IssuePath,
): void {
  addSharedCodedIssue(ctx, code, message, path);
}

/** An `optionId` is stable within its question, and rules reference it (R6). */
export const ChoiceOption = z
  .object({
    optionId: OptionId,
    label: LocalizedText,
    /**
     * The standalone option of a `multiChoice` (ADR-46), at most one per question.
     * Absent rather than `false`, so no existing definition changes.
     */
    exclusive: z.literal(true).optional(),
  })
  .superRefine((option, ctx) => {
    // Entries are non-empty strings, so one key is enough.
    if (Object.keys(option.label).length === 0) {
      addCodedIssue(ctx, "OPTION_LABEL_EMPTY", "Option label needs at least one locale entry", [
        "label",
      ]);
    }
  });
export type ChoiceOption = z.infer<typeof ChoiceOption>;

export const QuestionBase = z.object({
  questionId: QuestionId,
  label: LocalizedText,
  help: LocalizedText.optional(),
  required: z.boolean().default(false),
  /**
   * One optional message per constraint (ADR-32); an absent key inherits the
   * portal's default. Which keys are legal is a publish check.
   */
  messages: ValidationMessages.optional(),
});
export type QuestionBase = z.infer<typeof QuestionBase>;

// Duplicates across questions are fine, an optionId being question-scoped.
function checkUniqueOptionIds(options: readonly ChoiceOption[], ctx: z.core.$RefinementCtx): void {
  const seen = new Set<string>();
  options.forEach((option, index) => {
    if (seen.has(option.optionId)) {
      addCodedIssue(ctx, "DUPLICATE_OPTION_ID", `Duplicate optionId at options[${index}]`, [
        "options",
        index,
        "optionId",
      ]);
    } else {
      seen.add(option.optionId);
    }
  });
}

function exclusiveIndexes(options: readonly ChoiceOption[]): readonly number[] {
  return options.flatMap((option, index) => (option.exclusive === true ? [index] : []));
}

// Lexicographic order over the canonical date encoding is calendar order.
function exceeds(a: number | string, b: number | string): boolean {
  return typeof a === "number" && typeof b === "number" ? a > b : String(a) > String(b);
}

function checkMinMax(
  min: number | string | undefined,
  max: number | string | undefined,
  ctx: z.core.$RefinementCtx,
  code: QuestionDefinitionErrorCode,
  minField: string,
  maxField: string,
): void {
  if (min !== undefined && max !== undefined && exceeds(min, max)) {
    addCodedIssue(ctx, code, `constraints.${minField} must not exceed constraints.${maxField}`, [
      "constraints",
      minField,
    ]);
  }
}

const ShortTextQuestion = QuestionBase.extend({
  type: z.literal("shortText"),
  constraints: z
    .object({
      minLength: z.number().int().optional(),
      maxLength: z.number().int().optional(),
      pattern: z.string().optional(),
    })
    .prefault({}),
}).superRefine((question, ctx) => {
  const { minLength, maxLength, pattern } = question.constraints;
  checkMinMax(minLength, maxLength, ctx, "MIN_LENGTH_ABOVE_MAX_LENGTH", "minLength", "maxLength");
  if (pattern !== undefined) {
    const issue = checkSafePattern(pattern);
    if (issue !== undefined) {
      addCodedIssue(ctx, issue.code, issue.message, ["constraints", "pattern"]);
    }
  }
});

const LongTextQuestion = QuestionBase.extend({
  type: z.literal("longText"),
  constraints: z
    .object({
      minLength: z.number().int().optional(),
      maxLength: z.number().int().optional(),
    })
    .prefault({}),
}).superRefine((question, ctx) => {
  const { minLength, maxLength } = question.constraints;
  checkMinMax(minLength, maxLength, ctx, "MIN_LENGTH_ABOVE_MAX_LENGTH", "minLength", "maxLength");
});

const NumberQuestion = QuestionBase.extend({
  type: z.literal("number"),
  constraints: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      integer: z.boolean().default(false),
      decimalPlaces: z.number().int().min(1).max(6).optional(),
    })
    .prefault({}),
}).superRefine((question, ctx) => {
  const { min, max, integer, decimalPlaces } = question.constraints;
  checkMinMax(min, max, ctx, "MIN_ABOVE_MAX", "min", "max");
  if (decimalPlaces === undefined) return;
  // `integer: true` stays the one spelling of a whole number (ADR-32).
  if (integer) {
    addCodedIssue(
      ctx,
      "DECIMAL_PLACES_WITH_INTEGER",
      "constraints.decimalPlaces cannot be combined with constraints.integer",
      ["constraints", "decimalPlaces"],
    );
  }
  // The HTML step base is `min` when present, so an off-scale bound would make
  // every on-scale value a step mismatch in the browser.
  for (const [field, bound] of [
    ["min", min],
    ["max", max],
  ] as const) {
    if (bound !== undefined && !hasAtMostDecimalPlaces(bound, decimalPlaces)) {
      addCodedIssue(
        ctx,
        "BOUND_EXCEEDS_DECIMAL_PLACES",
        `constraints.${field} must have at most constraints.decimalPlaces decimal places`,
        ["constraints", field],
      );
    }
  }
});

// Only a pair a day cannot change can be judged here; the rest is a publish
// warning, because publish has to stay deterministic (ADR-45).
function checkDateBounds(
  min: DateBound | undefined,
  max: DateBound | undefined,
  ctx: z.core.$RefinementCtx,
): void {
  for (const [field, bound] of [
    ["min", min],
    ["max", max],
  ] as const) {
    if (bound === undefined || !isRelativeDateBound(bound)) continue;
    const { offset } = bound;
    if (offset === undefined) continue;
    if (offset.amount === 0) {
      addCodedIssue(
        ctx,
        "DATE_OFFSET_AMOUNT_ZERO",
        `constraints.${field}.offset.amount must not be zero; omit the offset for today itself`,
        ["constraints", field, "offset", "amount"],
      );
    } else if (Math.abs(offset.amount) > DATE_OFFSET_CAPS[offset.unit]) {
      addCodedIssue(
        ctx,
        "DATE_OFFSET_ABOVE_CAP",
        `constraints.${field}.offset.amount must be within ${String(DATE_OFFSET_CAPS[offset.unit])} ${offset.unit} of today`,
        ["constraints", field, "offset", "amount"],
      );
    }
  }
  if (min === undefined || max === undefined) return;
  if (!isRelativeDateBound(min) && !isRelativeDateBound(max)) {
    checkMinMax(min, max, ctx, "MIN_ABOVE_MAX", "min", "max");
    return;
  }
  if (isRelativeDateBound(min) && isRelativeDateBound(max) && comparableUnits(min, max)) {
    checkMinMax(dateOffsetAmount(min), dateOffsetAmount(max), ctx, "MIN_ABOVE_MAX", "min", "max");
  }
}

// A bound with no offset is today itself, which is zero in whichever unit the
// other one names.
function comparableUnits(min: RelativeDateBound, max: RelativeDateBound): boolean {
  return (
    min.offset === undefined || max.offset === undefined || min.offset.unit === max.offset.unit
  );
}

const DateQuestion = QuestionBase.extend({
  type: z.literal("date"),
  constraints: z
    .object({
      min: DateBound.optional(),
      max: DateBound.optional(),
    })
    .prefault({}),
}).superRefine((question, ctx) => {
  checkDateBounds(question.constraints.min, question.constraints.max, ctx);
});

const BooleanQuestion = QuestionBase.extend({
  type: z.literal("boolean"),
  /**
   * Authored labels (ADR-36), each falling back on its own to the compiler's
   * lexicon. Presentation only: the wire values and the answer do not change.
   */
  yesLabel: LocalizedText.optional(),
  noLabel: LocalizedText.optional(),
  /**
   * Consent (ADR-36). Absent rather than defaulted, so no existing definition
   * gains the object and nothing dispatches on its presence.
   */
  constraints: z.object({ requiredTrue: z.literal(true).optional() }).optional(),
}).superRefine((question, ctx) => {
  if (question.constraints?.requiredTrue !== true) return;
  // Presence stays `required`'s job, so the submission sweep is unchanged and an
  // unticked box is absence rather than a false answer.
  if (!question.required) {
    addCodedIssue(
      ctx,
      "REQUIRED_TRUE_WITHOUT_REQUIRED",
      "constraints.requiredTrue needs required: true; requiredTrue says the answer must be true, and required says the question must be answered",
      ["constraints", "requiredTrue"],
    );
  }
  if (question.noLabel !== undefined) {
    addCodedIssue(
      ctx,
      "CONSENT_NO_LABEL_NOT_ALLOWED",
      "A consent question presents one checkbox labelled by yesLabel, so there is no No answer for noLabel to label",
      ["noLabel"],
    );
  }
});

const SingleChoiceQuestion = QuestionBase.extend({
  type: z.literal("singleChoice"),
  options: z.array(ChoiceOption).min(1),
}).superRefine((question, ctx) => {
  checkUniqueOptionIds(question.options, ctx);
  // One choice is already exclusive of the others, so the marker would say nothing.
  for (const index of exclusiveIndexes(question.options)) {
    addCodedIssue(
      ctx,
      "EXCLUSIVE_OPTION_NOT_ALLOWED",
      `options[${String(index)}] stands alone, which only a multiChoice option may`,
      ["options", index, "exclusive"],
    );
  }
});

const MultiChoiceQuestion = QuestionBase.extend({
  type: z.literal("multiChoice"),
  options: z.array(ChoiceOption).min(1),
  constraints: z
    .object({
      minSelected: z.number().int().optional(),
      maxSelected: z.number().int().optional(),
    })
    .prefault({}),
}).superRefine((question, ctx) => {
  const { minSelected, maxSelected } = question.constraints;
  const exclusive = exclusiveIndexes(question.options);
  // A standalone option can never be part of a count, so neither bound counts it.
  const optionCount = question.options.length - exclusive.length;
  const counted =
    exclusive.length === 0
      ? "the number of options"
      : "the number of options that may be selected together, which excludes the one that stands alone";
  checkUniqueOptionIds(question.options, ctx);
  for (const index of exclusive.slice(1)) {
    addCodedIssue(
      ctx,
      "MULTIPLE_EXCLUSIVE_OPTIONS",
      `options[${String(index)}] stands alone, and a question may have only one such option`,
      ["options", index, "exclusive"],
    );
  }
  checkMinMax(
    minSelected,
    maxSelected,
    ctx,
    "MIN_SELECTED_ABOVE_MAX_SELECTED",
    "minSelected",
    "maxSelected",
  );
  if (maxSelected !== undefined && maxSelected > optionCount) {
    addCodedIssue(
      ctx,
      "MAX_SELECTED_ABOVE_OPTION_COUNT",
      `constraints.maxSelected must not exceed ${counted}`,
      ["constraints", "maxSelected"],
    );
  }
  // The transitive bound still applies when maxSelected is absent.
  if (minSelected !== undefined && minSelected > optionCount) {
    addCodedIssue(
      ctx,
      "MIN_SELECTED_ABOVE_OPTION_COUNT",
      `constraints.minSelected must not exceed ${counted}`,
      ["constraints", "minSelected"],
    );
  }
});

/**
 * The closed union of question types (DOMAIN_SCHEMA §2.2). Constraint
 * refinements run inside the matched variant, so a failed parse reports each.
 */
export const QuestionDefinition = z.discriminatedUnion("type", [
  ShortTextQuestion,
  LongTextQuestion,
  NumberQuestion,
  DateQuestion,
  BooleanQuestion,
  SingleChoiceQuestion,
  MultiChoiceQuestion,
]);
export type QuestionDefinition = z.infer<typeof QuestionDefinition>;

export type QuestionType = QuestionDefinition["type"];

export type BooleanQuestionDefinition = Extract<QuestionDefinition, { type: "boolean" }>;

/**
 * A consent question (ADR-36). An intersection rather than the `boolean` member
 * itself, so the false branch of the guard below still narrows to a boolean.
 */
export type ConsentQuestionDefinition = BooleanQuestionDefinition & {
  readonly constraints: { readonly requiredTrue: true };
};

/** A `boolean` whose answer must be `true` to be valid (ADR-36). */
export function isConsentQuestion(
  definition: QuestionDefinition,
): definition is ConsentQuestionDefinition {
  return definition.type === "boolean" && definition.constraints?.requiredTrue === true;
}

const QUESTION_TYPE_SET = {
  shortText: true,
  longText: true,
  number: true,
  date: true,
  boolean: true,
  singleChoice: true,
  multiChoice: true,
} as const satisfies Record<QuestionType, true>;

/** The closed set of question types, in DOMAIN_SCHEMA §2.2 order. */
// Cast justified: `Object.keys` of a `Record<QuestionType, true>` literal.
export const QUESTION_TYPES = Object.keys(QUESTION_TYPE_SET) as readonly QuestionType[];

/* v8 ignore next 5 -- compile-time never-exhaustiveness guard; unreachable */
function assertNeverQuestionType(definition: never): never {
  throw new Error(`Unhandled question type: ${String((definition as { type?: unknown }).type)}`);
}

/** Empty for a non-choice type. */
export function optionIdsOf(definition: QuestionDefinition): readonly OptionId[] {
  switch (definition.type) {
    case "shortText":
    case "longText":
    case "number":
    case "date":
    case "boolean":
      return [];
    case "singleChoice":
    case "multiChoice":
      return definition.options.map((option) => option.optionId);
    /* v8 ignore next 2 -- unreachable by construction */
    default:
      return assertNeverQuestionType(definition);
  }
}

/**
 * The id of the question's standalone option (ADR-46), or `undefined` where it has
 * none. Parse admits at most one, and only on a `multiChoice`.
 */
export function exclusiveOptionIdOf(definition: QuestionDefinition): OptionId | undefined {
  if (definition.type !== "multiChoice") return undefined;
  return definition.options.find((option) => option.exclusive === true)?.optionId;
}

// `undefined`, or `false` for a boolean flag, means the constraint is inactive.
// The `never` default makes a new question type decide its message keys.
function constraintBag(
  definition: QuestionDefinition,
): Partial<Record<ValidationMessageKey, unknown>> {
  switch (definition.type) {
    case "shortText": {
      const { minLength, maxLength, pattern } = definition.constraints;
      return { minLength, maxLength, pattern };
    }
    case "longText": {
      const { minLength, maxLength } = definition.constraints;
      return { minLength, maxLength };
    }
    case "number": {
      const { min, max, integer, decimalPlaces } = definition.constraints;
      return { min, max, integer, decimalPlaces };
    }
    case "date": {
      const { min, max } = definition.constraints;
      return { min, max };
    }
    case "boolean":
      return { requiredTrue: definition.constraints?.requiredTrue };
    case "singleChoice":
      return {};
    case "multiChoice": {
      const { minSelected, maxSelected } = definition.constraints;
      return { minSelected, maxSelected, exclusive: exclusiveOptionIdOf(definition) };
    }
    /* v8 ignore next 2 -- unreachable by construction */
    default:
      return assertNeverQuestionType(definition);
  }
}

/**
 * The only keys an author-supplied message map may use (ADR-32), in canonical
 * order. Stricter than what the type permits: a constraint the question does
 * not carry can never produce its error, so publish reports such a key. On a
 * consent question `requiredTrue` replaces `required` (ADR-36).
 */
export function authoredMessageKeys(
  definition: QuestionDefinition,
): readonly ValidationMessageKey[] {
  const active: Partial<Record<ValidationMessageKey, unknown>> = {
    required: isConsentQuestion(definition) ? undefined : definition.required,
    ...constraintBag(definition),
  };
  return VALIDATION_MESSAGE_KEYS.filter((key) => {
    const value = active[key];
    return value !== undefined && value !== false;
  });
}

/**
 * What the library stores per question version (DOMAIN_SCHEMA §4.2).
 * Immutability of a published version is storage's and publish's to enforce.
 */
export const QuestionVersionRecord = z.object({
  questionId: QuestionId,
  version: z.number().int().positive(),
  definition: QuestionDefinition,
});
export type QuestionVersionRecord = z.infer<typeof QuestionVersionRecord>;

function toDefinitionErrors(
  error: z.ZodError,
  fallback: QuestionDefinitionErrorCode,
): readonly QuestionDefinitionError[] {
  return toCodedErrors(QuestionDefinitionErrorCode, error, fallback);
}

/** Reports every violated refinement, never only the first. */
export function parseQuestionDefinition(
  value: unknown,
): Result<QuestionDefinition, readonly QuestionDefinitionError[]> {
  const result = QuestionDefinition.safeParse(value);
  return result.success
    ? ok(result.data)
    : err(toDefinitionErrors(result.error, "INVALID_QUESTION_DEFINITION"));
}

export function isQuestionDefinition(value: unknown): value is QuestionDefinition {
  return QuestionDefinition.safeParse(value).success;
}

/** An issue inside the embedded definition keeps its own code and path. */
export function parseQuestionVersionRecord(
  value: unknown,
): Result<QuestionVersionRecord, readonly QuestionDefinitionError[]> {
  const result = QuestionVersionRecord.safeParse(value);
  return result.success
    ? ok(result.data)
    : err(toDefinitionErrors(result.error, "INVALID_QUESTION_VERSION_RECORD"));
}

export function isQuestionVersionRecord(value: unknown): value is QuestionVersionRecord {
  return QuestionVersionRecord.safeParse(value).success;
}
