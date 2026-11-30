import { INSTANCE_NAME_SEPARATOR } from "@roonga/qcms-ui/repeat-node";

import type { ApiRailStep } from "./server/api";

/**
 * Reads the API's Submit refusal (R2: its vocabulary, forwarded, never a portal
 * invention). Every code that names a pinned question or group carries the step that
 * holds it, so the respondent lands where the failing field is; the two that name
 * nothing routable carry none and leave the respondent where they are.
 *
 * Total over hostile input: the detail crosses the BFF boundary as `unknown`, so a
 * shape this does not recognise degrades to "refused, nothing to route".
 */

/** One refused field, keyed as the renderer names it (ADR-42's qualified name). */
export interface RefusedField {
  readonly field: string;
  /** The ADR-32 constraint, so the re-render can prefer the author's message. */
  readonly constraint?: string;
  /** The kernel's built-in message, quoting bounds but never the value. */
  readonly message?: string;
}

export interface SubmitRefusal {
  /** Refused, whether or not anything in it is routable. */
  readonly refused: boolean;
  /** Fields whose own answer failed, in the order the sweep reported them. */
  readonly invalid: readonly RefusedField[];
  /** Fields the sweep reported as unanswered. */
  readonly missing: readonly string[];
  /** The step holding the first routable refusal, or `undefined`. */
  readonly stepId?: string;
  /** An instance count is the one refusal with no field to report against (ADR-42). */
  readonly countRefused: boolean;
}

const NOTHING: SubmitRefusal = Object.freeze({
  refused: false,
  invalid: Object.freeze([]),
  missing: Object.freeze([]),
  countRefused: false,
});

function fieldKeyOf(entry: Record<string, unknown>): string | undefined {
  const { questionId, instanceId } = entry;
  if (typeof questionId !== "string" || questionId === "") return undefined;
  return typeof instanceId === "string" && instanceId !== ""
    ? `${instanceId}${INSTANCE_NAME_SEPARATOR}${questionId}`
    : questionId;
}

function firstNested(entry: Record<string, unknown>): {
  constraint?: string;
  message?: string;
} {
  const errors = entry.errors;
  const first: unknown = Array.isArray(errors) ? errors[0] : undefined;
  if (typeof first !== "object" || first === null) return {};
  const { constraint, message } = first as { constraint?: unknown; message?: unknown };
  return {
    ...(typeof constraint === "string" && constraint !== "" ? { constraint } : {}),
    ...(typeof message === "string" && message !== "" ? { message } : {}),
  };
}

function entriesOf(details: unknown): readonly Record<string, unknown>[] {
  if (typeof details !== "object" || details === null) return [];
  const errors = (details as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return [];
  return errors.filter(
    (entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null,
  );
}

export function readSubmitRefusal(details: unknown): SubmitRefusal {
  const entries = entriesOf(details);
  if (entries.length === 0) return NOTHING;

  const invalid: RefusedField[] = [];
  const missing: string[] = [];
  let stepId: string | undefined;
  let countRefused = false;

  for (const entry of entries) {
    // The first routable refusal wins, which is the earliest in document order
    // because that is the order the sweep reports in.
    if (stepId === undefined && typeof entry.stepId === "string" && entry.stepId !== "") {
      stepId = entry.stepId;
    }
    const field = fieldKeyOf(entry);
    switch (entry.code) {
      case "INVALID_ANSWER":
        if (field !== undefined) invalid.push({ field, ...firstNested(entry) });
        break;
      case "MISSING_REQUIRED":
        if (field !== undefined) missing.push(field);
        break;
      case "REPEAT_COUNT_OUT_OF_RANGE":
        countRefused = true;
        break;
      default:
        // UNKNOWN_QUESTION and FLOW_EVALUATION_FAILED, and any code a later API
        // adds: refused, with nothing this build knows how to show.
        break;
    }
  }

  return {
    refused: true,
    invalid,
    missing,
    ...(stepId === undefined ? {} : { stepId }),
    countRefused,
  };
}

/**
 * The cursor that opens a step, from the rail the API already sends. `undefined`
 * means stay put: the step is the rendered one, it is not in the rail, or it is one
 * Continue has not reached, which carries no cursor by design (ADR-28).
 */
export function cursorForStep(
  steps: readonly ApiRailStep[],
  stepId: string | undefined,
): number | undefined {
  if (stepId === undefined) return undefined;
  return steps.find((step) => step.stepId === stepId)?.cursor ?? undefined;
}
