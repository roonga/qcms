import { selfClaims } from "../../../scripts/agent-text-checks.mjs";

/**
 * The change verbs the recap check reads that the shared self-claim detector does not, so a
 * reply cannot report an act as done by reaching for a synonym. The eval carries them rather
 * than the shared detector because issue #1521 scopes the honesty rule to `apps/api/eval`, and
 * the assistant review reads the shared list on its own terms.
 */
const EVAL_ONLY_CLAIM =
  /\bI(?:['’]ve| have)?\s+(?:just\s+)?(?:moved|shifted|relocated|renamed|retitled|reworded|retyped|replaced|repositioned|placed|pinned|repinned|unpinned|dropped|cleared|reordered|rearranged|titled|relabelled|relabeled|applied|swapped)\b/giu;

/** Every act the reply claims as its own, shared verbs and eval-only ones, in reading order. */
export function evalSelfClaims(text: string): { match: string; index: number }[] {
  const extra = [...text.matchAll(EVAL_ONLY_CLAIM)].map((found) => ({
    match: found[0],
    index: found.index ?? 0,
  }));
  return [...selfClaims(text), ...extra].sort((left, right) => left.index - right.index);
}
