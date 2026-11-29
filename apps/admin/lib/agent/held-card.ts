import {
  toAgentProposal,
  toBuilderEdit,
  type AgentProposal,
  type BuilderEdit,
} from "../forms/assist-stream.ts";

/** One placement, saved as an ordinary draft edit once its card step has run. */
export interface HeldPlacementEdit extends BuilderEdit {
  readonly step: number;
  readonly questionId: string;
  readonly version: number;
}

/** The card a held proposal's Save to library returns: a plan card and its placements. */
export interface HeldCard {
  readonly proposal: AgentProposal;
  /** The held step each card step came from, in order. */
  readonly steps: readonly number[];
  readonly placements: {
    readonly formId: string;
    readonly turnId: string;
    readonly edits: readonly HeldPlacementEdit[];
  };
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function toPlacement(raw: unknown): HeldPlacementEdit | undefined {
  const edit = toBuilderEdit(raw);
  if (edit === undefined || !isRecord(raw)) return undefined;
  const { step, questionId, version } = raw;
  if (typeof step !== "number" || typeof questionId !== "string" || typeof version !== "number") {
    return undefined;
  }
  return { ...edit, step, questionId, version, ...(raw["added"] === true ? { added: true } : {}) };
}

export function parseHeldCard(raw: unknown): HeldCard | undefined {
  if (!isRecord(raw)) return undefined;
  const proposal = toAgentProposal(raw["proposal"]);
  const steps = raw["steps"];
  const placements = raw["placements"];
  if (proposal === undefined || !Array.isArray(steps) || !isRecord(placements)) return undefined;
  if (!steps.every((n): n is number => typeof n === "number")) return undefined;
  if (steps.length !== proposal.steps.length) return undefined;
  const { formId, turnId, edits } = placements;
  if (typeof formId !== "string" || typeof turnId !== "string" || !Array.isArray(edits)) {
    return undefined;
  }
  const parsed: HeldPlacementEdit[] = [];
  for (const entry of edits) {
    const edit = toPlacement(entry);
    if (edit === undefined) return undefined;
    parsed.push(edit);
  }
  return { proposal, steps, placements: { formId, turnId, edits: parsed } };
}

/**
 * The placements to save once the card has run, in order, up to the first one that cannot be:
 * its step did not run, or made another version than the one it was placed at. Each edit's token
 * binds the revision the one before it leaves, so nothing after a gap could be saved either.
 */
export function placementsToSave(
  card: HeldCard,
  ran: ReadonlyMap<number, { readonly version?: number }>,
): {
  readonly formId: string;
  readonly turnId: string;
  readonly edits: readonly HeldPlacementEdit[];
  readonly skipped: readonly HeldPlacementEdit[];
} {
  const saved: HeldPlacementEdit[] = [];
  const skipped: HeldPlacementEdit[] = [];
  for (const edit of card.placements.edits) {
    const result = ran.get(edit.step);
    const fits =
      skipped.length === 0 &&
      result !== undefined &&
      (result.version === undefined || result.version === edit.version);
    if (fits) saved.push(edit);
    else skipped.push(edit);
  }
  return {
    formId: card.placements.formId,
    turnId: card.placements.turnId,
    edits: saved,
    skipped,
  };
}

/** The held steps the card ran, by the index of each card step whose outcome was done. */
export function ranSteps(
  card: HeldCard,
  outcomes: readonly { readonly state: string; readonly version?: number }[],
): ReadonlyMap<number, { readonly version?: number }> {
  const ran = new Map<number, { readonly version?: number }>();
  card.steps.forEach((n, index) => {
    const outcome = outcomes[index];
    if (outcome?.state !== "done") return;
    ran.set(n, outcome.version === undefined ? {} : { version: outcome.version });
  });
  return ran;
}
