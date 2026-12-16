import {
  instanceHoldsAnswers,
  removeButtonId,
  removeCancelId,
  type RosterOpRequest,
} from "@roonga/qcms-ui/repeat-node";

/**
 * What a no-JS roster press does before any write. A Remove of a live instance holding
 * answers asks; Cancel answers it; everything else, a confirmed Remove included, goes to
 * the API, which alone decides whether the instance and token are this session's.
 */
export type RosterPress =
  | { readonly kind: "ask"; readonly pendingRemoveId: string; readonly autofocusId: string }
  | { readonly kind: "cancel"; readonly autofocusId: string }
  | { readonly kind: "apply" };

export function rosterPress(
  operation: RosterOpRequest,
  values: Readonly<Record<string, unknown>>,
  rosterBefore: readonly string[],
): RosterPress {
  const instanceId = operation.instanceId;
  if (operation.op !== "remove" || instanceId === undefined) return { kind: "apply" };
  if (operation.stage === "cancel") {
    return { kind: "cancel", autofocusId: removeButtonId(instanceId) };
  }
  if (
    operation.stage === undefined &&
    rosterBefore.includes(instanceId) &&
    instanceHoldsAnswers(values, instanceId)
  ) {
    return { kind: "ask", pendingRemoveId: instanceId, autofocusId: removeCancelId(instanceId) };
  }
  return { kind: "apply" };
}
