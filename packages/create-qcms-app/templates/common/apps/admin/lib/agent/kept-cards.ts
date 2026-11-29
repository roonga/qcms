import { CONVERSATION_TURN_CAP } from "./conversation-state";
import { holdsReveal, wasRun, type AgentCardView } from "./plan-state";

/** Which settled cards the conversation keeps above the live one, and how many of them. */

interface KeptEntry {
  readonly card: AgentCardView;
}

/** A card the person confirmed, or one still holding a value nothing can produce again. */
export function keepsCard(card: AgentCardView): boolean {
  return wasRun(card) || holdsReveal(card);
}

/**
 * Kept cards follow the conversation's own cap, dropping the oldest. A reveal nobody has
 * dismissed cannot be shown again, so no cap drops the card holding one.
 */
export function cappedKeptCards<T extends KeptEntry>(entries: readonly T[]): readonly T[] {
  let over = entries.length - CONVERSATION_TURN_CAP;
  if (over <= 0) return entries;
  return entries.filter((entry) => {
    if (over <= 0 || holdsReveal(entry.card)) return true;
    over -= 1;
    return false;
  });
}
