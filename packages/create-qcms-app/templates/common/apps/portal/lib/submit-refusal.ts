import type { ComparisonFailure } from "@roonga/qcms-ui/step-errors";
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
  /**
   * Comparisons the sweep refused (ADR-47). Named by id rather than by field: the
   * control carrying the check is the one the compiled step document names, so the
   * message is resolved by the re-render that holds it.
   */
  readonly comparisons: readonly ComparisonFailure[];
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
  comparisons: Object.freeze([]),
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

/** A comparison refusal as the API sent it, or `undefined` when it names no id. */
function comparisonOf(entry: Record<string, unknown>): ComparisonFailure | undefined {
  const { comparisonId, instanceId } = entry;
  if (typeof comparisonId !== "string" || comparisonId === "") return undefined;
  return {
    comparisonId,
    ...(typeof instanceId === "string" && instanceId !== "" ? { instanceId } : {}),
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

/** The entries of one code, each paired with the field key it names. */
function fieldsOf(
  entries: readonly Record<string, unknown>[],
  code: string,
): readonly { readonly field: string; readonly entry: Record<string, unknown> }[] {
  return entries
    .filter((entry) => entry.code === code)
    .map((entry) => ({ field: fieldKeyOf(entry), entry }))
    .filter((named): named is { field: string; entry: Record<string, unknown> } => {
      return named.field !== undefined;
    });
}

function groupIdOf(entry: Record<string, unknown>): string | undefined {
  const { groupId } = entry;
  return typeof groupId === "string" && groupId !== "" ? groupId : undefined;
}

/**
 * A list per code rather than one pass with a branch each: a code this build does not
 * know - UNKNOWN_QUESTION, FLOW_EVALUATION_FAILED, one a later API adds - is then
 * refused with nothing to show by falling into no list at all.
 */
export function readSubmitRefusal(details: unknown): SubmitRefusal {
  const entries = entriesOf(details);
  if (entries.length === 0) return NOTHING;

  // The first entry naming a place wins. The sweep reports its per-question pass
  // before its comparison pass, so a missing answer outranks a failed comparison
  // wherever each sits.
  const place = entries.map(placeOf).find((at) => at !== undefined);
  const counts = entries.filter((entry) => entry.code === "REPEAT_COUNT_OUT_OF_RANGE");
  const countGroupId = counts.map(groupIdOf).find((groupId) => groupId !== undefined);

  return {
    refused: true,
    invalid: fieldsOf(entries, "INVALID_ANSWER").map((named) => ({
      field: named.field,
      ...firstNested(named.entry),
    })),
    missing: fieldsOf(entries, "MISSING_REQUIRED").map((named) => named.field),
    comparisons: entries
      .filter((entry) => entry.code === "COMPARISON_FAILED")
      .map(comparisonOf)
      .filter((failure): failure is ComparisonFailure => failure !== undefined),
    ...place,
    countRefused: counts.length > 0,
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
