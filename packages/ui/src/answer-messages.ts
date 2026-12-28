import { formatMessage, type MessageParams } from "./messages.ts";

/**
 * How a refused answer reads when its author wrote no message: one ICU MessageFormat
 * template per kernel code, from the host's catalog. `{limit}` is a length, count,
 * decimal-place or number bound, `{day}` a resolved date bound and `{option}` the
 * standalone option's label.
 */
export interface AnswerMessages {
  /** Any refusal with no entry of its own, and one whose parameters did not arrive. */
  readonly invalid: string;
  readonly invalidNumber: string;
  readonly invalidDate: string;
  readonly lengthBelowMin: string;
  readonly lengthAboveMax: string;
  readonly patternMismatch: string;
  readonly valueBelowMin: string;
  readonly valueAboveMax: string;
  readonly dayBelowMin: string;
  readonly dayAboveMax: string;
  readonly notAnInteger: string;
  readonly tooManyDecimalPlaces: string;
  readonly mustBeTrue: string;
  readonly tooFewSelected: string;
  readonly tooManySelected: string;
  readonly exclusiveCombined: string;
  readonly exclusiveCombinedNamed: string;
}

/** The English wording a host that passes no catalog gets, worded as the kernel's own messages. */
export const DEFAULT_ANSWER_MESSAGES: AnswerMessages = Object.freeze({
  invalid: "That answer is not valid.",
  invalidNumber: "Answer must be a finite number",
  invalidDate: "Answer must be a real calendar date in YYYY-MM-DD form",
  lengthBelowMin:
    "Answer must be at least {limit, plural, one {{limit} character} other {{limit} characters}}",
  lengthAboveMax:
    "Answer must be at most {limit, plural, one {{limit} character} other {{limit} characters}}",
  patternMismatch: "Answer does not match the required format",
  valueBelowMin: "Answer must be at least {limit}",
  valueAboveMax: "Answer must be at most {limit}",
  dayBelowMin: "Answer must be no earlier than {day}",
  dayAboveMax: "Answer must be no later than {day}",
  notAnInteger: "Answer must be a whole number",
  tooManyDecimalPlaces:
    "Answer must have at most {limit, plural, one {{limit} decimal place} other {{limit} decimal places}}",
  mustBeTrue: "You must agree to continue.",
  tooFewSelected: "Select at least {limit, plural, one {{limit} option} other {{limit} options}}",
  tooManySelected: "Select at most {limit, plural, one {{limit} option} other {{limit} options}}",
  exclusiveCombined: "That option has to be selected on its own",
  exclusiveCombinedNamed: '"{option}" has to be selected on its own',
});

/** A refusal as the API reported it: the kernel's code and parameters, never its prose. */
export interface CodedRejection {
  // eslint-disable-next-line sonarjs/no-redundant-optional
  readonly code?: string | undefined;
  // eslint-disable-next-line sonarjs/no-redundant-optional
  readonly params?: Readonly<Record<string, string | number>> | undefined;
}

type Wording = readonly [keyof AnswerMessages, MessageParams];

function numberParam(rejection: CodedRejection): number | undefined {
  const limit = rejection.params?.["limit"];
  return typeof limit === "number" ? limit : undefined;
}

function dayParam(rejection: CodedRejection): string | undefined {
  const day = rejection.params?.["day"];
  return typeof day === "string" ? day : undefined;
}

function counted(key: keyof AnswerMessages, rejection: CodedRejection): Wording {
  const limit = numberParam(rejection);
  return limit === undefined ? ["invalid", {}] : [key, { limit }];
}

function bound(
  quantity: keyof AnswerMessages,
  date: keyof AnswerMessages,
  rejection: CodedRejection,
): Wording {
  const day = dayParam(rejection);
  return day === undefined ? counted(quantity, rejection) : [date, { day }];
}

function wordingFor(rejection: CodedRejection, optionLabel: string | undefined): Wording {
  switch (rejection.code) {
    case "INVALID_NUMBER_ANSWER":
      return ["invalidNumber", {}];
    case "INVALID_DATE_ANSWER":
      return ["invalidDate", {}];
    case "LENGTH_BELOW_MIN":
      return counted("lengthBelowMin", rejection);
    case "LENGTH_ABOVE_MAX":
      return counted("lengthAboveMax", rejection);
    case "PATTERN_MISMATCH":
      return ["patternMismatch", {}];
    case "VALUE_BELOW_MIN":
      return bound("valueBelowMin", "dayBelowMin", rejection);
    case "VALUE_ABOVE_MAX":
      return bound("valueAboveMax", "dayAboveMax", rejection);
    case "NOT_AN_INTEGER":
      return ["notAnInteger", {}];
    case "TOO_MANY_DECIMAL_PLACES":
      return counted("tooManyDecimalPlaces", rejection);
    case "MUST_BE_TRUE":
      return ["mustBeTrue", {}];
    case "TOO_FEW_SELECTED":
      return counted("tooFewSelected", rejection);
    case "TOO_MANY_SELECTED":
      return counted("tooManySelected", rejection);
    case "EXCLUSIVE_OPTION_COMBINED":
      return optionLabel === undefined
        ? ["exclusiveCombined", {}]
        : ["exclusiveCombinedNamed", { option: optionLabel }];
    default:
      // The remaining codes are a malformed post or a server fault, nothing a respondent can act on.
      return ["invalid", {}];
  }
}

/**
 * The host's wording for a refused answer. `language` is the catalog's, which picks the
 * plural forms; `optionLabel` is the standalone option's label as the step shows it.
 */
export function answerRejectionMessage(
  rejection: CodedRejection | undefined,
  messages: AnswerMessages,
  language: string,
  optionLabel?: string,
): string {
  if (rejection === undefined) return formatMessage(messages.invalid, language);
  const [key, params] = wordingFor(rejection, optionLabel);
  return formatMessage(messages[key], language, params);
}
