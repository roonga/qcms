import { INSTANCE_NAME_SEPARATOR } from "@roonga/qcms-ui/repeat-node";

import type { ApiRailStep } from "./server/api";

// The API's Submit refusal, forwarded rather than interpreted (R2), and total over
// hostile input: the detail crosses the BFF boundary as `unknown`.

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
  /**
   * How far past that step's first view the refusal sits, for a step a
   * `perInstanceStep` group paginates into one view per instance (ADR-28 as amended,
   * Q22). Absent for every other presentation, whose instances share one view.
   */
  readonly viewOffset?: number;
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
  let viewOffset: number | undefined;
  let countRefused = false;

  for (const entry of entries) {
    // The first routable refusal wins, which is the earliest in document order
    // because that is the order the sweep reports in. Its view travels with it, so
    // the two can never be taken from different entries.
    if (stepId === undefined && typeof entry.stepId === "string" && entry.stepId !== "") {
      stepId = entry.stepId;
      const offset = entry.viewOffset;
      if (typeof offset === "number" && Number.isInteger(offset) && offset >= 0) {
        viewOffset = offset;
      }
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
    ...(viewOffset === undefined ? {} : { viewOffset }),
    countRefused,
  };
}

/**
 * Where to take the respondent, from the rail the API already sends.
 *
 * - a number is an explicit cursor: the refused step's first view plus the refused
 *   instance's offset within it, so a paginated step lands on the right instance
 *   rather than on its first (a completed step's rail cursor is its first view).
 * - `"current"` means the refusal names the rendered step, which carries no cursor
 *   by design (ADR-28), so the step is re-read rather than navigated to.
 * - `"default"` means no cursor at all: nothing is routable, or the step is one
 *   Continue has not reached. The cursor-less read serves the first incomplete view,
 *   which is a better answer than any view this build could pick.
 */
export type RefusalTarget = number | "current" | "default";

export function refusalTarget(
  steps: readonly ApiRailStep[],
  refusal: Pick<SubmitRefusal, "stepId" | "viewOffset">,
): RefusalTarget {
  if (refusal.stepId === undefined) return "default";
  const entry = steps.find((step) => step.stepId === refusal.stepId);
  if (entry === undefined) return "default";
  if (entry.cursor !== null) return entry.cursor + (refusal.viewOffset ?? 0);
  return entry.state === "current" ? "current" : "default";
}
