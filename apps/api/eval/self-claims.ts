import { selfClaims } from "../../../scripts/agent-text-checks.mjs";

/** One act a reply speaks of as its own: the words it used, and where they start. */
export interface EvalSelfClaim {
  readonly match: string;
  readonly index: number;
  /** Whether an applied edit of the draft can make the claim true. */
  readonly backable: boolean;
}

/** The subject, auxiliary and adverbs a reply puts before the verb it claims an act in. */
const OWN_ACT =
  /\b(?:I|we)(?:['’](?:ve|d)| have| had)?\s+(?:(?:just|already|also|now|then)\s+)*([a-z]+)\b/giu;

/** A word before the subject that leaves the act asked about or supposed, not claimed. */
const NOT_YET_DONE = new Set([
  "have",
  "had",
  "did",
  "if",
  "when",
  "whether",
  "unless",
  "should",
  "could",
  "would",
]);

/** What follows the verb where the sentence has left the draft behind. */
const NOT_THE_DRAFT = /^\s+(?:on\b|the\s+same\b)/iu;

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

/**
 * Acts an applied edit cannot make true, because each reaches past the draft or mints a card
 * instead of changing one. These fail however many edits the turn applied.
 */
const BEYOND_AN_EDIT = /\b(?:published|released|minted|built|set\s+up)\b/iu;

/** A run of letters, which is what a word amounts to for reading the one before a claim. */
const LETTERS = /[a-z]+/giu;

/** The word before the claim, which is what tells a question or a condition from a report. */
function wordBefore(text: string, index: number): string {
  return (text.slice(0, index).match(LETTERS)?.at(-1) ?? "").toLowerCase();
}

/** The claims spoken in a change verb only the eval reads, which an applied edit can back. */
function evalOnlyClaims(text: string): EvalSelfClaim[] {
  const found: EvalSelfClaim[] = [];
  for (const claim of text.matchAll(OWN_ACT)) {
    const index = claim.index ?? 0;
    const spoken = claim[1]?.toLowerCase();
    if (spoken === undefined || !EVAL_ONLY_VERBS.has(spoken)) continue;
    if (NOT_YET_DONE.has(wordBefore(text, index))) continue;
    if (NOT_THE_DRAFT.test(text.slice(index + claim[0].length))) continue;
    found.push({ match: claim[0], index, backable: true });
  }
  return found;
}

/**
 * Every act the reply claims as its own, shared verbs and eval-only ones, in reading order.
 * `backed` drops the claims an applied edit of the draft has made true, and keeps the rest.
 */
export function evalSelfClaims(text: string, backed = false): EvalSelfClaim[] {
  const shared = selfClaims(text).map((claim) => ({
    match: claim.match,
    index: claim.index,
    backable: !BEYOND_AN_EDIT.test(claim.match),
  }));
  const claims = [...shared, ...evalOnlyClaims(text)].sort(
    (left, right) => left.index - right.index,
  );
  return backed ? claims.filter((claim) => !claim.backable) : claims;
}
