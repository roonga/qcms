import { displayText } from "./card-copy.ts";
import type { HeldCard } from "./held-card.ts";
import type { HeldState, HeldStep } from "./held-proposal.ts";
import type { DraftForm } from "../forms/types.ts";

/**
 * Where a held question goes, as the card says it: a named step of the draft, the form it is
 * already on, or nowhere the draft can name.
 */
export type HeldPlace =
  | { readonly kind: "step"; readonly stepId: string; readonly title: string }
  | { readonly kind: "repin" }
  | { readonly kind: "none" };

export function heldPlace(step: HeldStep | undefined, draft: DraftForm | null): HeldPlace {
  const placement = step?.placement;
  if (placement === undefined) return { kind: "none" };
  if ("repin" in placement) return { kind: "repin" };
  if (!("stepId" in placement)) return { kind: "none" };
  const found = draft?.steps.find((entry) => entry.stepId === placement.stepId);
  const title = displayText(found?.title);
  return title === undefined ? { kind: "none" } : { kind: "step", stepId: placement.stepId, title };
}

/**
 * What the card's title can promise. Every step adding a new question to one named step is the
 * common case and is said in full; new questions spread over steps name no single step; anything
 * else changes questions the library already holds, which is a save rather than an addition.
 */
export type HeldHeadline =
  | { readonly kind: "add-to-step"; readonly count: number; readonly step: string }
  | { readonly kind: "add-to-steps"; readonly count: number }
  | { readonly kind: "save"; readonly count: number };

export function heldHeadline(state: HeldState, draft: DraftForm | null): HeldHeadline {
  const steps = state.proposal.steps;
  const count = steps.length;
  const places = steps.map((step) => heldPlace(step, draft));
  const stepIds = new Set<string>();
  for (const place of places) {
    if (place.kind === "step") stepIds.add(place.stepId);
  }
  const allNewAndPlaced =
    steps.every((step) => step.kind === "question.create") &&
    places.every((place) => place.kind === "step");
  if (!allNewAndPlaced) return { kind: "save", count };
  const first = places[0];
  if (stepIds.size === 1 && first?.kind === "step") {
    return { kind: "add-to-step", count, step: first.title };
  }
  return { kind: "add-to-steps", count };
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, member]) => member !== undefined)
      .sort(([a], [b]) => a.localeCompare(b, "en"));
    const members = entries.map(([key, member]) => JSON.stringify(key) + ":" + stable(member));
    return `{${members.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Whether the card the API minted runs exactly the held steps the person was shown, each with the
 * same kind and arguments. Only then may their Confirm on those steps stand for the card's own.
 */
export function cardMatchesHeld(card: HeldCard, state: HeldState | undefined): boolean {
  if (state === undefined || card.steps.length !== state.proposal.steps.length) return false;
  return card.steps.every((n, index) => {
    const held = state.proposal.steps.find((step) => step.n === n);
    const minted = card.proposal.steps[index];
    return (
      held !== undefined &&
      minted !== undefined &&
      held.kind === minted.kind &&
      stable(held.args) === stable(minted.args)
    );
  });
}
