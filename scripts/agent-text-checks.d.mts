export interface TermHit {
  readonly term: string;
  readonly match: string;
  readonly index: number;
}

export interface TextHit {
  readonly match: string;
  readonly index: number;
}

export declare const PROMPT_AVOID_WORDS: readonly string[];
export declare const SELF_CLAIM_VERBS: readonly string[];
export declare const PROMPT_SOURCE: string;
export declare const REVIEW_ONLY_TERMS: readonly string[];
export declare const FORBIDDEN_TERMS: readonly string[];
export declare const ID_PREFIXES: readonly string[];
export declare const ID_PATTERN: RegExp;

export declare function termPattern(term: string): RegExp;

export declare function findForbiddenTerms(text: string, terms?: readonly string[]): TermHit[];

export declare function findIdentifiers(text: string): TextHit[];

export declare function firstSentence(text: string): string;

export declare function stripSpeakerLabel(text: string): string;

/** `null` when the opening sentence is within what the prompt allows. */
export declare function openingFault(spoken: string): string | null;

export declare function selfClaims(text: string): TextHit[];

export interface ReplyBudget {
  readonly sentences: number;
  readonly words: number;
}

export declare const REPLY_BUDGET: {
  readonly edits: ReplyBudget;
  readonly card: ReplyBudget;
  readonly answer: ReplyBudget;
};

export declare function sentenceCount(spoken: string): number;

export declare function wordCount(spoken: string): number;

/** `null` when the reply keeps to the budget. */
export declare function budgetFault(spoken: string, budget: ReplyBudget): string | null;

/** `null` when the reply reports none of the turn's own edits back as done. */
export declare function editRecapFault(spoken: string, edits: number): string | null;
