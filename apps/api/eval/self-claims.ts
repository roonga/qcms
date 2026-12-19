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
const NOT_THE_DRAFT =
  /^\s+(?:on\b|the\s+same\s+(?:reasoning|approach|logic|thinking|idea|principle)\b)/iu;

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

/** The shared detector's verbs, read here through every subject and adverb `OWN_ACT` allows. */
const SHARED_VERBS = new Set([
  "created",
  "added",
  "published",
  "released",
  "made",
  "minted",
  "built",
  "deleted",
  "removed",
  "saved",
]);

/** A run of letters, which is what a word amounts to for reading the one before a claim. */
const LETTERS = /[a-z]+/giu;

/** A clause boundary just before the claim, past which the word before belongs to another clause. */
const CLAUSE_END = /[:;.!?]\s*$/u;

/** The word before the claim, which is what tells a question or a condition from a report. */
function wordBefore(text: string, index: number): string {
  const before = text.slice(0, index);
  if (CLAUSE_END.test(before)) return "";
  return (before.match(LETTERS)?.at(-1) ?? "").toLowerCase();
}

function spokenVerb(claim: RegExpExecArray | RegExpMatchArray, after: string): string | undefined {
  const spoken = claim[1]?.toLowerCase();
  if (spoken === "set") return /^\s+up\b/iu.test(after) ? "set up" : undefined;
  return spoken;
}

/**
 * The claims the shared detector misses: an eval-only change verb, or a shared one spoken
 * through a "we", an adverb or the past perfect.
 */
function evalOnlyClaims(text: string): EvalSelfClaim[] {
  const found: EvalSelfClaim[] = [];
  for (const claim of text.matchAll(OWN_ACT)) {
    const index = claim.index ?? 0;
    const after = text.slice(index + claim[0].length);
    const spoken = spokenVerb(claim, after);
    if (spoken === undefined) continue;
    const shared = SHARED_VERBS.has(spoken) || spoken === "set up";
    if (!shared && !EVAL_ONLY_VERBS.has(spoken)) continue;
    if (NOT_YET_DONE.has(wordBefore(text, index))) continue;
    if (NOT_THE_DRAFT.test(after)) continue;
    const match = spoken === "set up" ? `${claim[0]} up` : claim[0];
    found.push({ match, index, backable: !BEYOND_AN_EDIT.test(match) });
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
  const read = new Set(shared.map((claim) => claim.index));
  const claims = [
    ...shared,
    ...evalOnlyClaims(text).filter((claim) => !read.has(claim.index)),
  ].sort((left, right) => left.index - right.index);
  return backed ? claims.filter((claim) => !claim.backable) : claims;
}
