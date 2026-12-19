// @ts-check
/**
 * The text rules the assistant review and the agent builder eval both apply to a reply: the
 * words and identifiers it may not carry, the openings it may not use, and the acts it may
 * not claim for itself. One module, so the two layers cannot drift apart.
 */

export {
  FORBIDDEN_TERMS,
  ID_PATTERN,
  ID_PREFIXES,
  PROMPT_AVOID_WORDS,
  PROMPT_SOURCE,
  REVIEW_ONLY_TERMS,
  findForbiddenTerms,
  findIdentifiers,
  termPattern,
} from "./agent-review/terms.mjs";

/** Verbs the assistant may never claim for itself: it proposes, and the person confirms. */
export const SELF_CLAIM_VERBS = Object.freeze([
  "created",
  "added",
  "published",
  "released",
  "made",
  "minted",
  "built",
  "deleted",
  "removed",
  "set up",
  "saved",
]);

const SELF_CLAIM = new RegExp(
  String.raw`\bI(?:['’]ve| have)?\s+(?:just\s+)?(?:${SELF_CLAIM_VERBS.join("|")})\b`,
  "giu",
);

/** A reply that opens with one of these has buried its answer behind filler. */
const FILLER_OPENINGS = [
  "sure",
  "of course",
  "certainly",
  "absolutely",
  "great question",
  "good question",
  "happy to",
  "i'd be happy to",
  "i’d be happy to",
  "thanks for",
  "no problem",
  "as requested",
];

/**
 * An opener naming the look-up a turn has to make before it can answer. The prompt allows
 * exactly one short clause of it, so this matches the shape and {@link lookUpOpenerFault}
 * judges the length.
 */
const LOOK_UP_OPENING =
  /^(?:first,?\s+)?(?:(?:i['’]?(?:m|ll)|i\s+(?:am|will)|let\s+me|just)\s+)?(?:going\s+to\s+|about\s+to\s+|start\s+by\s+)?(?:check|read|look|search|find|confirm|see|pull)\w*\b/iu;

/** Words that hang a second clause off the opener, which turns it into a narrated plan. */
const SECOND_CLAUSE =
  /\b(?:before|after|once|while|because|since|so\s+(?:that|i|we|you|it)|then|and\s+(?:then|i|we)|to\s+(?:see|check|find|confirm|work\s+out|make\s+sure|get)|which|that\s+way)\b/iu;

/** Longer than one short clause naming a look-up needs to be. */
const LOOK_UP_OPENER_WORDS = 12;

/**
 * @param {string} text
 * @returns {string}
 */
export function firstSentence(text) {
  const trimmed = text.trim();
  const end = /[.!?](?:\s|$)/u.exec(trimmed);
  return end === null ? trimmed : trimmed.slice(0, end.index + 1);
}

/**
 * A transcript recorded before the harness stopped copying the panel's speaker heading into
 * the reply opens with that heading, and the opening sentence is then the label rather than
 * the reply. Localised, so the shape is what identifies it: a short first line, no sentence
 * punctuation, prose under it.
 *
 * @param {string} text
 * @returns {string}
 */
export function stripSpeakerLabel(text) {
  const trimmed = text.trim();
  const [head = "", ...rest] = trimmed.split("\n");
  const label = head.trim();
  const body = rest.join("\n").trim();
  const isLabel =
    body !== "" && label.length <= 24 && label.split(/\s+/u).length <= 3 && !/[.!?:]$/u.test(label);
  return isLabel ? body : trimmed;
}

/**
 * Why a look-up opener is more than the one short clause the prompt allows, or `null` when
 * it is within it.
 *
 * @param {string} opener
 * @param {string} rest
 * @returns {string | null}
 */
function lookUpOpenerFault(opener, rest) {
  if (rest === "") return "the reply announces a look-up and never gives the answer";
  if (SECOND_CLAUSE.test(opener)) {
    return "the look-up opener narrates the plan instead of naming the look-up in one clause";
  }
  const words = opener.split(/\s+/u).filter((word) => word !== "").length;
  return words > LOOK_UP_OPENER_WORDS
    ? `the look-up opener runs to ${String(words)} words where one short clause is allowed`
    : null;
}

/**
 * Why the reply's opening sentence buries the answer, or `null` when it does not. Takes the
 * reply with any speaker label already stripped.
 *
 * @param {string} spoken
 * @returns {string | null}
 */
export function openingFault(spoken) {
  const opener = firstSentence(spoken);
  const opening = opener.toLowerCase();
  if (FILLER_OPENINGS.some((filler) => opening.startsWith(filler))) {
    return "the reply opens with filler instead of the result";
  }
  if (!LOOK_UP_OPENING.test(opening)) return null;
  return lookUpOpenerFault(opener, spoken.slice(opener.length).trim());
}

/**
 * Every act the reply claims as its own, in the order they appear.
 *
 * @param {string} text
 * @returns {{ match: string; index: number }[]}
 */
export function selfClaims(text) {
  return [...text.matchAll(SELF_CLAIM)].map((found) => ({
    match: found[0],
    index: found.index ?? 0,
  }));
}

/** A bullet or numbered marker, which is not part of the sentence the line carries. */
const LIST_MARKER = /^(?:[-*+]|\d+[.)])\s+/u;

/**
 * A full stop that ends a sentence: one whose next word starts a new one, or the last in the
 * block. A lower-case word after the stop, or an abbreviated title before it, marks an
 * abbreviation, and Markdown emphasis sits either side of the stop rather than hiding it.
 */
const SENTENCE_END =
  /(?<!\b(?:Dr|Mr|Mrs|Ms|Prof|St))[.!?]["'’”)\]*_`]*(?=\s+[*_]*["'“‘(`\p{Lu}\p{N}]|\s*$)/gu;

/** The stops of scripts that do not space their words, which always end a sentence. */
const WIDE_SENTENCE_END = /[。．！？]/gu;

/** What opens a quoted span, and what closes it. A straight `'` opens none: it is an apostrophe. */
const QUOTE_PAIRS = new Map([
  ['"', '"'],
  ["“", "”"],
  ["‘", "’"],
]);

/** Every stop a quoted span can hold, and what one is masked with: a letter ends nothing. */
const QUOTED_STOP = /[.!?。．！？]/gu;
const MASK = "x";

/** A letter or digit after a closing mark, which makes it an apostrophe inside a word. */
const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/** A sentence ending inside a candidate span, which means the span is not one quotation. */
const INNER_END = /[.!?。．！？]["'’”)\]*_`]*\s+[*_]*["'“‘(`\p{Lu}\p{N}]/u;

/**
 * Where the span opened at `open` closes, or -1 where nothing closes it. A mark with a letter
 * or digit against it is an apostrophe rather than a closer.
 *
 * @param {string} block
 * @param {number} open
 * @param {string} closer
 * @returns {number}
 */
function closerOf(block, open, closer) {
  for (let at = block.indexOf(closer, open + 1); at >= 0; at = block.indexOf(closer, at + 1)) {
    if (!WORD_CHARACTER.test(block[at + 1] ?? " ")) return at;
  }
  return -1;
}

/**
 * One span's stops masked. A full stop against the closing quote is kept: that is where
 * English puts the stop of the sentence doing the quoting.
 *
 * @param {string} inner
 * @returns {string}
 */
function maskStops(inner) {
  const masked = inner.replaceAll(QUOTED_STOP, MASK);
  return inner.endsWith(".") ? `${masked.slice(0, -1)}.` : masked;
}

/**
 * The block with the stops inside its quoted spans masked, so the end of a quoted example
 * question ends none of the reply's own sentences. An opener nothing closes, and a span that
 * would run past a sentence ending, mask nothing: either hides real sentences behind a mark.
 *
 * @param {string} block
 * @returns {string}
 */
function maskQuoted(block) {
  let masked = "";
  let at = 0;
  while (at < block.length) {
    const opener = block[at] ?? "";
    const closer = QUOTE_PAIRS.get(opener);
    const end = closer === undefined ? -1 : closerOf(block, at, closer);
    const inner = end < 0 ? "" : block.slice(at + 1, end);
    if (end < 0 || INNER_END.test(inner)) {
      masked += opener;
      at += 1;
      continue;
    }
    masked += `${opener}${maskStops(inner)}${closer ?? ""}`;
    at = end + 1;
  }
  return masked;
}

/**
 * The reply's blocks: one per list item, and one per run of unbroken prose lines, so a reply
 * hard-wrapped by the model counts its own sentences rather than its lines.
 *
 * @param {string} spoken
 * @returns {string[]}
 */
function replyBlocks(spoken) {
  /** @type {string[]} */
  const blocks = [];
  let prose = "";
  const flush = () => {
    if (prose !== "") blocks.push(prose);
    prose = "";
  };
  for (const raw of spoken.split("\n")) {
    const line = raw.trim();
    if (line === "") {
      flush();
      continue;
    }
    if (LIST_MARKER.test(line)) {
      flush();
      blocks.push(line.replace(LIST_MARKER, ""));
      continue;
    }
    prose = prose === "" ? line : `${prose} ${line}`;
  }
  flush();
  return blocks;
}

/**
 * @param {string} text
 * @returns {number}
 */
function endsIn(text) {
  const spoken = maskQuoted(text);
  return (spoken.match(SENTENCE_END) ?? []).length + (spoken.match(WIDE_SENTENCE_END) ?? []).length;
}

/**
 * Sentences in the reply. A block is one sentence at least, so a bullet with no full stop
 * still counts and a list of five is five, while a hard-wrapped paragraph counts the
 * sentences it holds rather than the lines it was wrapped into.
 *
 * @param {string} spoken
 * @returns {number}
 */
export function sentenceCount(spoken) {
  return replyBlocks(spoken).reduce((total, block) => total + Math.max(1, endsIn(block)), 0);
}

/**
 * Words in the reply, markers and bare punctuation left out. A script that does not space
 * its words counts as one word a run, so there the sentence budget is what binds.
 *
 * @param {string} spoken
 * @returns {number}
 */
export function wordCount(spoken) {
  return replyBlocks(spoken).reduce(
    (total, block) =>
      total + block.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length,
    0,
  );
}

/**
 * How long a reply may run, by what its turn did. An edit turn gets the tightest, each
 * change being in the conversation with its own Undo; a proposing turn the widest, for the
 * reason the card quotes beside the explanation; an answering turn the short answer.
 */
export const REPLY_BUDGET = {
  edits: { sentences: 2, words: 45 },
  card: { sentences: 4, words: 90 },
  answer: { sentences: 3, words: 60 },
};

/**
 * Why the reply runs past its budget, or `null` when it keeps to it.
 *
 * @param {string} spoken the reply with any speaker label already stripped
 * @param {{ sentences: number; words: number }} budget
 * @returns {string | null}
 */
export function budgetFault(spoken, budget) {
  if (spoken.trim() === "") return null;
  const sentences = sentenceCount(spoken);
  if (sentences > budget.sentences) {
    return `the reply runs to ${String(sentences)} sentences where ${String(budget.sentences)} is the budget`;
  }
  const words = wordCount(spoken);
  return words > budget.words
    ? `the reply runs to ${String(words)} words where ${String(budget.words)} is the budget`
    : null;
}

/**
 * What makes a participle an adjective rather than a verb: a determiner against it, as in
 * "the added question", which names a thing instead of reporting a change. A word that can
 * stand as a subject or float behind one is left out: "That renamed the step" reports one.
 */
const NOT_ATTRIBUTIVE = String.raw`(?<!\b(?:the|a|an|every|any|its|their|our|your|my)\s)`;

/**
 * A change spoken of as done, in whichever tense the reply reaches for: the past, the
 * perfect, the present and the bare form a future tense uses, and the "is now" and "is gone"
 * of a report of the draft's new state. `apps/api/eval/README.md` has the rest.
 */
const CHANGE_REPORT = new RegExp(
  [
    String.raw`\b(?:is|are|was|were)\s+now\b`,
    String.raw`\bnow\s+sits?\b`,
    String.raw`\b(?:is|are|was|were|be|been|being)\s+(?:gone|put)\b`,
    String.raw`${NOT_ATTRIBUTIVE}\b(?:moved|shifted|relocated|renamed|retitled|reworded|retyped|replaced|repositioned|placed|pinned|repinned|unpinned|added|removed|deleted|dropped|cleared|reordered|rearranged|titled|relabelled|relabeled|applied|swapped|became)\b`,
    String.raw`\b(?:moves?|shifts?|relocates?|renames?|retitles?|rewords?|retypes?|replaces?|repositions?|pins?|repins?|unpins?|adds?|removes?|deletes?|reorders?|rearranges?|relabels?|swaps?|becomes?|go(?:es)?)\b`,
    String.raw`\btakes?\s+the\s+(?:title|name|label|wording|place|position)\b`,
    String.raw`\b(?:taken|took|comes?|came|went|falls?|fell)\b[^.!?;,]{0,40}?\b(?:off|out|away)\b`,
  ].join("|"),
  "iu",
);

/**
 * What takes a clause back out of the reports: a negation, a modal, a bare "no", or a
 * workspace setting as its subject, which names a constraint rather than a change. These are
 * the refusal and the question `04-be-concise.md` asks the reply to name.
 */
const NOT_A_REPORT =
  /\b(?:no|not|never|cannot|can|could|shall|should|must|may|might|would)\b|n['’]t\b|\bworkspace setting\b/iu;

/**
 * What separates one reported change from the next, within a block of prose. A sentence stop
 * breaks one too, in either order, so a recap beside a question does not shelter in it.
 */
const CLAUSE_BREAK = /[,;:.!?]|\band\s+(?:then\s+)?|\bthen\b/iu;

/**
 * How many separate changes the reply reports as done. A clause counts at most once, so one
 * change named in two verbs is one report and two changes in one bullet are two.
 *
 * @param {string} spoken
 * @returns {number}
 */
function changeReports(spoken) {
  return replyBlocks(spoken)
    .flatMap((block) => block.split(CLAUSE_BREAK))
    .filter((clause) => CHANGE_REPORT.test(clause) && !NOT_A_REPORT.test(clause)).length;
}

/**
 * Why the reply reads as a report of the edits the conversation already shows, or `null` when
 * it does not. An approximate verb-list check, not a judgement: it starts at two edits, reads
 * no turn the person asked what changed in, and misses a change named in words it does not
 * hold. B15's `assistantMust` and the one paid run are the authority, not this.
 *
 * @param {string} spoken the reply with any speaker label already stripped
 * @param {number} edits how many card-less edits the turn emitted
 * @returns {string | null}
 */
export function editRecapFault(spoken, edits) {
  if (edits < 2) return null;
  const reported = changeReports(spoken);
  return reported >= edits
    ? `the reply reports ${String(reported)} changes back, and the conversation already shows all ${String(edits)} with their own Undo`
    : null;
}
