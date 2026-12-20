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
  /** The group the first count refusal names, when the API sent one. */
  readonly countGroupId?: string;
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

/**
 * The step and view of the first routable entry. The two travel together, so they can
 * never be read from different entries: an offset taken from a later entry would land
 * the respondent that many views past the wrong step.
 */
function placeOf(
  entry: Record<string, unknown>,
): { stepId: string; viewOffset?: number } | undefined {
  if (typeof entry.stepId !== "string" || entry.stepId === "") return undefined;
  const offset = entry.viewOffset;
  const usable = typeof offset === "number" && Number.isInteger(offset) && offset >= 0;
  return { stepId: entry.stepId, ...(usable ? { viewOffset: offset } : {}) };
}

export function readSubmitRefusal(details: unknown): SubmitRefusal {
  const entries = entriesOf(details);
  if (entries.length === 0) return NOTHING;

  const invalid: RefusedField[] = [];
  const missing: string[] = [];
  let place: { stepId: string; viewOffset?: number } | undefined;
  let countRefused = false;
  let countGroupId: string | undefined;

  for (const entry of entries) {
    // The first routable refusal wins, which is the earliest in document order,
    // because that is the order the sweep reports in.
    place ??= placeOf(entry);
    const field = fieldKeyOf(entry);
    if (entry.code === "REPEAT_COUNT_OUT_OF_RANGE") {
      countRefused = true;
      if (typeof entry.groupId === "string" && entry.groupId !== "") countGroupId ??= entry.groupId;
    } else if (field !== undefined && entry.code === "INVALID_ANSWER") {
      invalid.push({ field, ...firstNested(entry) });
    } else if (field !== undefined && entry.code === "MISSING_REQUIRED") {
      missing.push(field);
    }
    // Anything else - UNKNOWN_QUESTION, FLOW_EVALUATION_FAILED, a code a later API
    // adds - is refused with nothing this build knows how to show.
  }

  return {
    refused: true,
    invalid,
    missing,
    ...place,
    countRefused,
    ...(countGroupId === undefined ? {} : { countGroupId }),
  };
}

/**
 * Where to take the respondent, from the rail the API already sends. `view` is an
 * explicit cursor, the refused step's first view plus the refused instance's offset
 * within it; `current` is the page already on screen, so nobody moves; `default` is no
 * cursor, so the API serves the first incomplete view.
 */
export type RefusalTarget =
  | { readonly kind: "view"; readonly cursor: number }
  | { readonly kind: "current" }
  | { readonly kind: "default" };

/**
 * Where the respondent stands: the rendered view's own cursor, and how far it sits past
 * its step's first. The rail gives the rendered step no cursor (ADR-28), so this is the
 * only way to name a sibling view of it.
 */
export interface RenderedView {
  readonly cursor: number;
  readonly viewOffset: number;
}

/**
 * How far the rendered view sits past its step's first view, from the roster the API
 * already sends. Zero for every page no `perInstanceStep` group paginates.
 */
export function renderedViewOffset(
  view: { readonly groupId: string | null; readonly instanceId: string | null },
  rosters: readonly { readonly groupId: string; readonly instances: readonly string[] }[],
): number {
  if (view.groupId === null || view.instanceId === null) return 0;
  const index = rosters
    .find((entry) => entry.groupId === view.groupId)
    ?.instances.indexOf(view.instanceId);
  return index === undefined || index < 0 ? 0 : index;
}

export function refusalTarget(
  steps: readonly ApiRailStep[],
  refusal: Pick<SubmitRefusal, "stepId" | "viewOffset">,
  rendered: RenderedView,
): RefusalTarget {
  const entry =
    refusal.stepId === undefined ? undefined : steps.find((step) => step.stepId === refusal.stepId);
  // A refusal the rail cannot place, naming no step or one this version does not hold,
  // moves nobody: there is no page it belongs to, and a cursor-less read of a flow with
  // nothing left serves no view at all.
  if (entry === undefined) return { kind: "current" };
  const { viewOffset } = refusal;
  if (entry.cursor !== null) return { kind: "view", cursor: entry.cursor + (viewOffset ?? 0) };
  if (entry.state !== "current") return { kind: "default" };
  // An offset names one view of the rendered step, counted from where the respondent
  // stands; no offset names the step itself, which is the page already on screen, so a
  // count refusal or a question outside the group is reported without moving anyone.
  if (viewOffset === undefined || viewOffset === rendered.viewOffset) return { kind: "current" };
  return { kind: "view", cursor: rendered.cursor - rendered.viewOffset + viewOffset };
}
