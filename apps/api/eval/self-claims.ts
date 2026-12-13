import { selfClaims } from "../../../scripts/agent-text-checks.mjs";

/** A past-tense act the reply speaks of itself, whatever the verb turns out to be. */
const OWN_ACT = /\bI(?:['’]ve| have)?\s+(?:just\s+)?([a-z]+)\b/giu;

/**
 * The change verbs the recap check reads that the shared self-claim detector does not, so a
 * reply cannot report an act as done by reaching for a synonym. They sit here because the
 * assistant review reads the shared list on its own terms.
 */
const EVAL_ONLY_VERBS = new Set([
  "moved",
  "shifted",
  "relocated",
  "renamed",
  "retitled",
  "reworded",
  "retyped",
  "replaced",
  "repositioned",
  "placed",
  "pinned",
  "repinned",
  "unpinned",
  "dropped",
  "cleared",
  "reordered",
  "rearranged",
  "titled",
  "relabelled",
  "relabeled",
  "applied",
  "swapped",
]);

/** Every act the reply claims as its own, shared verbs and eval-only ones, in reading order. */
export function evalSelfClaims(text: string): { match: string; index: number }[] {
  const extra: { match: string; index: number }[] = [];
  for (const found of text.matchAll(OWN_ACT)) {
    const verb = found[1]?.toLowerCase();
    if (verb !== undefined && EVAL_ONLY_VERBS.has(verb)) {
      extra.push({ match: found[0], index: found.index ?? 0 });
    }
  }
  return [...selfClaims(text), ...extra].sort((left, right) => left.index - right.index);
}
