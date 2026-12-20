import {
  exclusiveOptionIdOf,
  isConsentQuestion,
  isRelativeDateBound,
  VALIDATION_MESSAGE_KEYS,
} from "@roonga/qcms-core";
import type { DateBound, LocaleCode, LocalizedText, QuestionDefinition } from "@roonga/qcms-core";

import type { CompiledComparison } from "./comparisons.js";
import type { A2UINode } from "./types.js";

/**
 * Question-type to A2UI component mapping (`docs/a2ui-mapping.md`). A
 * constraint-derived prop is an advisory hint; server-side validation is the
 * authority, and no control sets `errorMessage`: that slot is the renderer's to
 * fill from server validation, routed by `name`.
 */

/** Resolves a {@link LocalizedText} to a display string for the active locale. */
export type TextResolver = (text: LocalizedText) => string;

/** Above this count a `singleChoice` compiles to a `Select`, not a `RadioGroup`. */
export const SINGLE_CHOICE_SELECT_THRESHOLD = 7;

/** The wire values a boolean question's two radios carry. */
export const BOOLEAN_TRUE_VALUE = "true";
export const BOOLEAN_FALSE_VALUE = "false";

/**
 * The QCMS-owned consent node (ADR-36): a group carrying the question's `label` as
 * its name, its `help` as the description, and one checkbox labelled by `yesLabel`.
 * The vendored `Checkbox` has a label and no description, and a vendored
 * `CheckboxGroup` would be indistinguishable from a `multiChoice` (ADR-22).
 */
export const CONSENT_NODE_TYPE = "Consent";

/**
 * The boolean child-label lexicon, by language subtag with an English fallback.
 * A default, not the only source: authored labels override it one at a time
 * (ADR-36), and the wire values never move.
 */
type Affirmation = { readonly yes: string; readonly no: string };

export const BOOLEAN_AFFIRMATION: { readonly en: Affirmation } & Readonly<
  Record<string, Affirmation>
> = {
  en: { yes: "Yes", no: "No" },
};

function affirmationFor(locale: LocaleCode): Affirmation {
  const language = locale.split("-")[0] ?? "";
  // `.en` is a guaranteed key, so the fallback is total.
  return BOOLEAN_AFFIRMATION[language] ?? BOOLEAN_AFFIRMATION.en;
}

/** Insertion order matters: the output is byte-compared. */
function compact(props: Record<string, unknown>): Readonly<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Author validation messages for one question in the active locale (ADR-32), in the
 * kernel's canonical key order so the document is a function of content (ADR-18).
 */
function authorMessages(
  question: QuestionDefinition,
  resolve: TextResolver,
): Readonly<Record<string, string>> | undefined {
  const { messages } = question;
  if (messages === undefined) return undefined;
  const resolved: Record<string, string> = {};
  for (const key of VALIDATION_MESSAGE_KEYS) {
    const text = messages[key];
    if (text !== undefined) {
      resolved[key] = resolve(text);
    }
  }
  return Object.keys(resolved).length === 0 ? undefined : resolved;
}

function baseControlProps(
  question: QuestionDefinition,
  resolve: TextResolver,
  comparisons: readonly CompiledComparison[] | undefined,
): Record<string, unknown> {
  return {
    label: resolve(question.label),
    description: question.help === undefined ? undefined : resolve(question.help),
    name: question.questionId,
    isRequired: question.required ? true : undefined,
    messages: authorMessages(question, resolve),
    // Beside `messages` rather than inside it: a comparison message is keyed by
    // `comparisonId`, which a fixed key set cannot admit (ADR-47).
    comparisons: comparisons === undefined || comparisons.length === 0 ? undefined : comparisons,
  };
}

/**
 * A decimal scale compiles to the matching power of ten, which the strict
 * `NumberField` schema already carries; `formatOptions` is not in that schema and
 * the renderer derives the format from this prop instead.
 */
function numberStep(constraints: {
  readonly integer: boolean;
  readonly decimalPlaces?: number | undefined;
}): number | undefined {
  if (constraints.integer) return 1;
  const { decimalPlaces } = constraints;
  return decimalPlaces === undefined ? undefined : Number(`1e-${String(decimalPlaces)}`);
}

/**
 * The vendored `DatePicker` takes a string bound, and a relative one is stored
 * unresolved so the document does not depend on the publish day (ADR-45), so it
 * travels in a QCMS wrapper prop instead.
 */
function literalBound(bound: DateBound | undefined): string | undefined {
  return bound === undefined || isRelativeDateBound(bound) ? undefined : bound;
}

function relativeBounds(
  min: DateBound | undefined,
  max: DateBound | undefined,
): Readonly<Record<string, DateBound>> | undefined {
  const bounds = compact({
    min: min !== undefined && isRelativeDateBound(min) ? min : undefined,
    max: max !== undefined && isRelativeDateBound(max) ? max : undefined,
  }) as Readonly<Record<string, DateBound>>;
  return Object.keys(bounds).length === 0 ? undefined : bounds;
}

function radioChild(value: string, label: string): A2UINode {
  return { type: "Radio", props: { value, label } };
}

function checkboxChild(value: string, label: string): A2UINode {
  return { type: "Checkbox", props: { value, label } };
}

/**
 * Compile one pinned question to its A2UI control node. `comparisons` is the
 * compiled list this question's control carries, absent for all but the later
 * side of a comparison (ADR-47), so a form with none compiles as it always did.
 */
export function questionToNode(
  question: QuestionDefinition,
  resolve: TextResolver,
  locale: LocaleCode,
  comparisons?: readonly CompiledComparison[],
): A2UINode {
  const base = baseControlProps(question, resolve, comparisons);
  switch (question.type) {
    case "shortText":
      return {
        type: "TextField",
        props: compact({
          ...base,
          minLength: question.constraints.minLength,
          maxLength: question.constraints.maxLength,
          pattern: question.constraints.pattern,
        }),
      };
    case "longText":
      return {
        type: "TextArea",
        props: compact({
          ...base,
          minLength: question.constraints.minLength,
          maxLength: question.constraints.maxLength,
        }),
      };
    case "number":
      return {
        type: "NumberField",
        props: compact({
          ...base,
          minValue: question.constraints.min,
          maxValue: question.constraints.max,
          step: numberStep(question.constraints),
        }),
      };
    case "date": {
      const { min, max } = question.constraints;
      return {
        type: "DatePicker",
        props: compact({
          ...base,
          granularity: "day",
          minValue: literalBound(min),
          maxValue: literalBound(max),
          dateBounds: relativeBounds(min, max),
        }),
      };
    }
    case "boolean": {
      const lexicon = affirmationFor(locale);
      if (isConsentQuestion(question)) {
        // The admin previews drafts, so the node stays renderable before anyone writes
        // the agreement; publish refuses the missing `yesLabel`, so this never ships.
        return {
          type: CONSENT_NODE_TYPE,
          props: compact({
            ...base,
            yesLabel: question.yesLabel === undefined ? lexicon.yes : resolve(question.yesLabel),
          }),
        };
      }
      const yes = question.yesLabel === undefined ? lexicon.yes : resolve(question.yesLabel);
      const no = question.noLabel === undefined ? lexicon.no : resolve(question.noLabel);
      return {
        type: "RadioGroup",
        props: compact(base),
        children: [radioChild(BOOLEAN_TRUE_VALUE, yes), radioChild(BOOLEAN_FALSE_VALUE, no)],
      };
    }
    case "singleChoice":
      if (question.options.length > SINGLE_CHOICE_SELECT_THRESHOLD) {
        return {
          type: "Select",
          props: compact({
            ...base,
            items: question.options.map((option) => ({
              label: resolve(option.label),
              value: option.optionId,
            })),
          }),
        };
      }
      return {
        type: "RadioGroup",
        props: compact(base),
        children: question.options.map((option) =>
          radioChild(option.optionId, resolve(option.label)),
        ),
      };
    case "multiChoice": {
      // The vendored Checkbox schema is strict and carries no such prop (ADR-22), so the
      // marker travels on the group in a QCMS wrapper prop naming the option.
      const exclusiveOptionId = exclusiveOptionIdOf(question);
      return {
        type: "CheckboxGroup",
        props: compact({
          ...base,
          orientation: "vertical",
          exclusive: exclusiveOptionId === undefined ? undefined : { optionId: exclusiveOptionId },
        }),
        children: question.options.map((option) =>
          checkboxChild(option.optionId, resolve(option.label)),
        ),
      };
    }
    /* v8 ignore next 2 -- unreachable by construction (exhaustive union) */
    default:
      return assertNeverQuestion(question);
  }
}

/* v8 ignore next 3 -- compile-time never-exhaustiveness guard; unreachable */
function assertNeverQuestion(question: never): never {
  throw new Error(`Unhandled question type: ${String((question as { type?: unknown }).type)}`);
}
