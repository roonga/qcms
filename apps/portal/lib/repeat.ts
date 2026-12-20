import {
  addButtonId,
  instanceLabelFor,
  INSTANCE_NAME_SEPARATOR,
} from "@roonga/qcms-ui/repeat-node";
import type { A2UIAnswerValue, A2UIStepDocument } from "@roonga/qcms-ui";

export function focusAfterRemoval(
  before: readonly string[],
  removed: string,
  groupId: string,
): string {
  const index = before.indexOf(removed);
  if (index < 0) return before[0] ?? addButtonId(groupId);
  const next = before[index + 1];
  if (next !== undefined) return next;
  const previous = before[index - 1];
  if (previous !== undefined) return previous;
  return addButtonId(groupId);
}

export function focusAfterAdd(
  minted: readonly string[],
  groupId: string,
  paginated = false,
): string | undefined {
  if (paginated) return undefined;
  return minted[0] ?? addButtonId(groupId);
}

/**
 * Read from the stored document's templates rather than from an expanded tree so a
 * removed instance can still be named: by the time its announcement is composed it has
 * no node left anywhere, and the template plus its pre-removal ordinal is enough.
 */
export function instanceLabelTemplates(
  document: A2UIStepDocument | null,
): ReadonlyMap<string, string> {
  const templates = new Map<string, string>();
  if (document === null) return templates;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const record = node as Record<string, unknown>;
    const props = record["props"];
    if (record["type"] === "RepeatGroup" && typeof props === "object" && props !== null) {
      const p = props as Record<string, unknown>;
      if (typeof p["groupId"] === "string" && typeof p["instanceLabel"] === "string") {
        templates.set(p["groupId"], p["instanceLabel"]);
      }
    }
    for (const value of Object.values(record)) walk(value);
  };
  walk(document.root);
  return templates;
}

/**
 * A repeating group's own label, from the stored document; `undefined` for a group the
 * step does not hold, so an id that came back from a cookie names nothing it is not.
 */
export function groupLabel(
  document: A2UIStepDocument | null,
  groupId: string | undefined,
): string | undefined {
  if (document === null || groupId === undefined) return undefined;
  let found: string | undefined;
  const walk = (node: unknown): void => {
    if (found !== undefined) return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const record = node as Record<string, unknown>;
    const props = record["props"];
    if (record["type"] === "RepeatGroup" && typeof props === "object" && props !== null) {
      const p = props as Record<string, unknown>;
      if (p["groupId"] === groupId && typeof p["label"] === "string" && p["label"] !== "") {
        found = p["label"];
        return;
      }
    }
    for (const value of Object.values(record)) walk(value);
  };
  walk(document.root);
  return found;
}

/**
 * `undefined` when the group or the instance is not in that roster, which a caller turns
 * into a sentence naming no instance rather than one naming the `ins_` id, which is
 * never something a respondent reads (ADR-42).
 */
export function resolvedInstanceLabel(
  templates: ReadonlyMap<string, string>,
  groupId: string,
  roster: readonly string[],
  instanceId: string,
): string | undefined {
  const template = templates.get(groupId);
  const index = roster.indexOf(instanceId);
  if (template === undefined || index < 0) return undefined;
  return instanceLabelFor(template, index + 1);
}

/**
 * Maps the API's projection pair onto the renderer's own `view` option, which is the one
 * place a narrowing is expressed, so the two portal paths cannot narrow differently. It
 * decides nothing: the cursor and the view list are the API's (R2).
 */
export function viewNarrowing(view: {
  readonly groupId: string | null;
  readonly instanceId: string | null;
}): { readonly groupId: string; readonly instanceId: string } | undefined {
  const { groupId, instanceId } = view;
  if (groupId === null || instanceId === null) return undefined;
  return { groupId, instanceId };
}

/**
 * The page chrome needs this because the progress indicator counts views, so without the
 * instance's name a paginated group's pages are indistinguishable from ordinary steps.
 *
 * Resolved against the full roster, so the ordinal is the instance's place in the group
 * rather than in a one-element list.
 */
export function viewInstanceLabel(
  templates: ReadonlyMap<string, string>,
  rosters: Readonly<Record<string, readonly string[]>>,
  view: { readonly groupId: string | null; readonly instanceId: string | null },
): string | undefined {
  const narrowed = viewNarrowing(view);
  if (narrowed === undefined) return undefined;
  return resolvedInstanceLabel(
    templates,
    narrowed.groupId,
    rosters[narrowed.groupId] ?? [],
    narrowed.instanceId,
  );
}

/**
 * What an Add or Remove hands back for the re-render of the step it posted from.
 *
 * It lives here rather than in the action's own module because a `"use server"` file may
 * export async functions and nothing else, and Next's refusal is a 500 on the action's
 * own POST rather than a build error.
 */
export interface RosterActionState {
  /**
   * The carrier: the whole step rather than a refused subset, which is why it rides the
   * POST body and the action's own 200 rather than a cookie.
   */
  readonly values: Readonly<Record<string, A2UIAnswerValue>>;
  /** Becomes an `autofocus` attribute, never a fragment (Q11). */
  readonly autofocusId?: string;
  readonly message?: string;
  /** The instance whose Remove is waiting for the respondent's confirm. */
  readonly pendingRemoveId?: string;
}

export const NO_ROSTER_ACTION: RosterActionState = { values: {} };

export const SESSION_FIELD = "__qsid";

/**
 * The qualified name is the field's whole identity above the API, which takes the two
 * parts separately, so this is the one place the name is taken apart and every caller
 * that posts an answer goes through it (Q15).
 */
export function splitFieldKey(field: string): { questionId: string; instanceId?: string } {
  const cut = field.indexOf(INSTANCE_NAME_SEPARATOR);
  if (cut < 0) return { questionId: field };
  return { instanceId: field.slice(0, cut), questionId: field.slice(cut + 1) };
}
