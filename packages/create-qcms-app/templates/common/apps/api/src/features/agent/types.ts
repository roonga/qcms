import type { Appearance, FormDefinition, QuestionDefinition, QuestionId } from "@roonga/qcms-core";

import type { PendingQuestionVersion, PublishIssue, PublishWarning } from "../forms/handler.js";
import type { OfferedActionKind } from "./grant-filter.js";
import type { HeldProposal, HeldStep, HeldTarget } from "./held-proposal.js";
import type { BuilderFactsBody } from "./schema.js";
import type { BuilderEditOp } from "./tools/edit.js";
import type { Proposal, ProposedStep, ProposeOutcome } from "./tools/propose.js";

export interface AssistTextTurn {
  readonly role: "user" | "assistant";
  readonly content: string;
}

/** One step's outcome, carrying the kind's allowlisted non-secret result fields only. */
export interface ActionStepResult {
  readonly kind: string;
  readonly outcome: "done" | "failed" | "pending-approval" | "not-run" | "cancelled" | "expired";
  readonly result?: Readonly<Record<string, string | number | boolean | undefined>> | undefined;
}

/**
 * What ran, what failed and what did not run, after the user confirmed a card or a plan
 * (section 5.3). The admin writes it, so no model text reaches it, and the allowlist is
 * what keeps a minted URL, a secret or an export's bytes out of it.
 */
export interface ActionResultTurn {
  readonly role: "action-result";
  readonly proposalId: string;
  readonly steps: readonly ActionStepResult[];
}

/**
 * A card the person has been shown and has not acted on. The browser is the only holder of
 * that fact, because no proposal is stored between turns, so without this turn the model
 * reads a conversation in which it never proposed anything and proposes the same card again.
 */
export interface WaitingProposalTurn {
  readonly role: "proposal";
  readonly proposalId: string;
  readonly steps: readonly { readonly kind: string }[];
}

/**
 * What became of a builder turn's edits, which only the browser knows: it applied them, and
 * the person may have undone some since. The admin writes it from the save responses.
 */
export interface EditResultTurn {
  readonly role: "edit-result";
  readonly edits: readonly {
    readonly op: BuilderEditOp;
    readonly outcome: "applied" | "undone" | "failed" | "not-run";
  }[];
}

export type AssistTurn = AssistTextTurn | ActionResultTurn | WaitingProposalTurn | EditResultTurn;

/** Definition only: no response counts, no respondent data, no answer values. */
export interface LibraryEntry {
  readonly questionId: QuestionId;
  readonly slug: string;
  readonly version: number;
  readonly definition: QuestionDefinition;
}

/** Search rather than a preloaded array: bulk-loading would put every question in every upstream payload. */
export interface QuestionLibraryPort {
  search(query: string | undefined, limit: number): Promise<readonly LibraryEntry[]>;
}

/** Advisory only: there is no publish counterpart, by construction. */
export interface DraftVerdict {
  readonly issues: readonly PublishIssue[];
  readonly warnings: readonly PublishWarning[];
}

/**
 * `pending` names question versions the caller knows will exist by the time the draft is
 * saved, which is what lets a plan's draft be validated against the questions its own
 * earlier steps create.
 */
export type ValidateDraftPort = (
  definition: FormDefinition,
  pending?: readonly PendingQuestionVersion[],
) => Promise<DraftVerdict>;

/**
 * The PII boundary is this object's shape: `validate` and `questionLibrary` are the
 * entire window, both definition-only, and neither takes a caller-controlled table,
 * query or session id.
 */
export interface AssistContext {
  readonly draft: FormDefinition;
  readonly questionLibrary: QuestionLibraryPort;
  readonly conversation: readonly AssistTurn[];
  readonly validate: ValidateDraftPort;
  readonly maxSteps: number;
}

/** What a draft projection tells the model: the visible set, never an answer value. */
export interface DraftProjection {
  /** `false` with a reason for a draft that does not compile, which cannot be projected. */
  readonly projected: boolean;
  readonly reason?: string;
  readonly visibleSteps: readonly string[];
  readonly visibleQuestions: readonly string[];
  readonly complete: boolean;
}

/**
 * Hypothetical answers travel inward only, from the model to the kernel; nothing a
 * respondent submitted is read here.
 */
export type ProjectDraftPort = (input: {
  readonly formId?: string | undefined;
  readonly answers: Readonly<Record<string, unknown>>;
}) => Promise<DraftProjection>;

/**
 * The working definition of the form a tool names, defaulting to the form the screen
 * names. It checks the caller's own grant on that form before it reads it, which is what
 * lets a turn on one screen work on another subject the caller may reach.
 */
export type FormDefinitionPort = (input: {
  readonly formId?: string | undefined;
  readonly action: "read" | "write" | "preview";
}) => Promise<{ readonly formId: string; readonly definition: FormDefinition }>;

/**
 * The propose tool's port. It validates, filters and signs; it executes nothing, so a
 * screen that offers no action kind simply has no port.
 */
export type ProposePort = (input: {
  readonly steps: readonly ProposedStep[];
  /** The plan's outcome as the assistant wrote it, which the card may use as its heading. */
  readonly title?: string | undefined;
  /** The assistant's own declaration that a second card has to follow this one. */
  readonly thenAnother?: boolean | undefined;

  readonly proposalsThisTurn: number;
  /** False for a builder turn that holds its library steps: the checks run and no token is signed. */
  readonly mintToken?: boolean | undefined;
  /**
   * The draft this turn proposed, if it proposed one. The kind that applies it is refused
   * without it, so no card can offer to apply a draft the server never validated.
   */
  readonly proposedDraft?:
    | {
        readonly definition: FormDefinition;
        readonly newQuestions: readonly QuestionDefinition[];
      }
    | undefined;
}) => Promise<ProposeOutcome>;

export interface RuleVerdict {
  readonly ruleId: string;
  readonly outcome: "match" | "noMatch" | "unavailable";
  readonly reason: string | null;
  readonly references: readonly string[];
  readonly targetGroupId: string | null;
  readonly instanceOutcomes:
    readonly { readonly instanceId: string; readonly outcome: "match" | "noMatch" }[] | null;
}

/**
 * Hypothetical answers travel inward only, as {@link ProjectDraftPort}'s do: these are the
 * model's own hypotheses and nothing a respondent submitted is read.
 */
export type TestRulePort = (input: {
  readonly formId?: string | undefined;
  readonly ruleId: string;
  readonly answers: Readonly<Record<string, unknown>>;
  readonly instances?: Readonly<Record<string, readonly string[]>> | undefined;
}) => Promise<RuleVerdict>;

/** Structure only: which ids moved, and how many rules each side carries. */
export interface FormVersionDiff {
  readonly from: string;
  readonly to: string;
  readonly fromFound: boolean;
  readonly toFound: boolean;
  /** Typed rather than left to the counts, so a side that does not exist cannot read as an empty one. */
  readonly outcome: "compared" | "unavailable";
  readonly identical: boolean | null;
  readonly stepsAdded: readonly string[] | null;
  readonly stepsRemoved: readonly string[] | null;
  readonly questionsAdded: readonly string[] | null;
  readonly questionsRemoved: readonly string[] | null;
  readonly questionsRepinned:
    | readonly {
        readonly questionId: string;
        readonly from: number;
        readonly to: number;
      }[]
    | null;
  readonly ruleCountFrom: number | null;
  readonly ruleCountTo: number | null;
}

/** `null` names the working draft on either side, which is what the versions screen diffs against. */
export type DiffFormVersionsPort = (input: {
  readonly formId?: string | undefined;
  readonly from: number | null;
  readonly to: number | null;
}) => Promise<FormVersionDiff>;

export interface LinkCounts {
  readonly environment: string;
  readonly active: number;
  readonly consumed: number;
  readonly revoked: number;
  readonly expired: number;
  readonly total: number;
}

export type CountLinksPort = (input: {
  readonly formId?: string | undefined;
}) => Promise<LinkCounts>;

/** One form's secure links by state. A link's URL is a bearer credential and never travels. */
export interface LinkListing extends LinkCounts {
  readonly formId: string;
  readonly links: readonly {
    readonly linkId: string;
    readonly state: "active" | "consumed" | "revoked" | "expired";
    readonly oneTime: boolean;
    readonly expiresAt: string | null;
    readonly createdAt: string | null;
  }[];
}

export type ListLinksPort = (input: {
  readonly formId?: string | undefined;
  readonly limit: number;
}) => Promise<LinkListing>;

/** The response list's own four filters and nothing else; no filter takes an answer value. */
export interface ResponseFilterInput {
  readonly formId?: string | undefined;
  readonly version?: number | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly flagged?: boolean | undefined;
  readonly limit: number;
}

/** Metadata only, under the same projection the response screens' facts use. */
export interface ResponseMetadataRow {
  readonly sessionId: string;
  readonly formVersion: number;
  readonly startedAt: string | null;
  readonly submittedAt: string | null;
  readonly accessMode: string;
  readonly flagged: boolean;
  readonly flaggedReason: string | null;
}

export interface ResponsePage {
  readonly total: number;
  readonly responses: readonly ResponseMetadataRow[];
}

export type ListResponsesPort = (input: ResponseFilterInput) => Promise<ResponsePage>;

export type CountResponsesPort = (
  input: Omit<ResponseFilterInput, "limit">,
) => Promise<{ readonly total: number }>;

/** Delivery state and timing, never a payload, a response body or a last-error string. */
export interface DeliveryStatusReport {
  readonly scanned: number;
  readonly truncated: boolean;
  readonly delivered: number;
  readonly pending: number;
  readonly dead: number;
  readonly cancelled: number;
  readonly endpoints: readonly {
    readonly webhookId: string;
    readonly url: string;
    readonly active: boolean;
  }[];
}

export type DeliveryStatusPort = (input: {
  readonly formId?: string | undefined;
  readonly webhookId?: string | undefined;
}) => Promise<DeliveryStatusReport>;

/** Endpoint configuration and delivery state. Never a payload, a body or an error string. */
export interface WebhookListing {
  readonly formId: string;
  readonly environment: string;
  readonly endpoints: readonly {
    readonly webhookId: string;
    readonly url: string;
    readonly active: boolean;
    readonly createdAt: string | null;
  }[];
  readonly deliveries: readonly {
    readonly deliveryId: string;
    readonly eventType: string;
    readonly state: "delivered" | "cancelled" | "dead" | "pending";
    readonly attempts: number;
    readonly lastStatus: number | null;
    readonly lastAttemptAt: string | null;
    readonly deliveredAt: string | null;
    readonly nextAttemptAt: string | null;
  }[];
}

export type ListWebhooksPort = (input: {
  readonly formId?: string | undefined;
  readonly limit: number;
}) => Promise<WebhookListing>;

export interface DeadLetterCounts {
  readonly scanned: number;
  readonly truncated: boolean;
  readonly total: number;
  readonly byForm: readonly { readonly formId: string; readonly count: number }[];
}

export type CountDeadLettersPort = () => Promise<DeadLetterCounts>;

/** Which top-level members of the definition differ, never their content. */
export interface QuestionVersionDiff {
  readonly questionId: string;
  readonly from: number;
  readonly to: number;
  readonly fromFound: boolean;
  readonly toFound: boolean;
  /** Typed rather than left to the field list, so a version that does not exist cannot read as identical. */
  readonly outcome: "compared" | "unavailable";
  readonly identical: boolean | null;
  readonly statusFrom: string | null;
  readonly statusTo: string | null;
  readonly typeFrom: string | null;
  readonly typeTo: string | null;
  readonly changedFields: readonly string[] | null;
}

export type DiffQuestionVersionsPort = (input: {
  readonly questionId?: string | undefined;
  readonly from: number;
  readonly to: number;
}) => Promise<QuestionVersionDiff>;

/** One form as its authoring screens see it: structure, release state and the pins that block a publish. */
export interface FormReport {
  readonly formId: string;
  readonly slug: string;
  readonly title: string | null;
  readonly environment: string;
  readonly defaultLocale: string;
  readonly hasDraft: boolean;
  readonly latestPublishedVersion: number | null;
  readonly releasedVersion: number | null;
  /** Where respondents open the form in production, once a version is live there. */
  readonly publicAddress: string | null;
  readonly closed: boolean;
  readonly challengeRequired: boolean;
  readonly stepCount: number;
  readonly questionCount: number;
  readonly ruleCount: number;
  readonly steps: readonly {
    readonly stepId: string;
    readonly title: string | null;
    readonly questionCount: number;
  }[];
  readonly rules: readonly { readonly ruleId: string; readonly targets: readonly string[] }[];
  readonly pinnedQuestions: readonly { readonly questionId: string; readonly version: number }[];
  readonly unpublishedPins: readonly { readonly questionId: string; readonly version: number }[];
  /** The workspace's appearance lock, which refuses every appearance change at the save. */
  readonly appearanceLocked: boolean;
  /**
   * The whole working draft, and the latest published version. Authoring content, opaque
   * like a question definition: a summary cannot be edited without dropping whatever it
   * leaves out, and a draft save replaces the draft wholesale.
   */
  readonly definition: unknown;
  readonly publishedDefinition: unknown;
}

export type ReadFormPort = (input: { readonly formId?: string | undefined }) => Promise<FormReport>;

export interface FormVersionListing {
  readonly formId: string;
  readonly versions: readonly {
    readonly version: number;
    readonly publishedAt: string | null;
    readonly releasedIn: readonly string[];
    readonly stepCount: number;
    readonly questionCount: number;
  }[];
}

export type ListFormVersionsPort = (input: {
  readonly formId?: string | undefined;
  readonly limit: number;
}) => Promise<FormVersionListing>;

/** One question's own versions, with the definition of the version the call names. */
export interface QuestionReport {
  readonly questionId: string;
  readonly slug: string;
  readonly workspaceId: string;
  readonly versions: readonly {
    readonly version: number;
    readonly status: string;
    readonly publishedAt: string | null;
    readonly type: string | null;
  }[];
  readonly definitionVersion: number | null;
  /** Opaque on purpose: a question definition is author content the kernel validates. */
  readonly definition: unknown;
}

export type ReadQuestionPort = (input: {
  readonly questionId?: string | undefined;
  readonly version?: number | undefined;
}) => Promise<QuestionReport>;

export interface QuestionLibraryListing {
  readonly matched: number;
  readonly page: number;
  readonly questions: readonly {
    readonly questionId: string;
    readonly slug: string;
    readonly latestVersion: number;
    readonly latestStatus: string;
    readonly publishedAt: string | null;
  }[];
}

export type ListQuestionsPort = (input: {
  readonly query?: string | undefined;
  readonly limit: number;
  readonly page: number;
}) => Promise<QuestionLibraryListing>;

/** Where a form stands in each of the deployment's environments, and how it got there. */
export interface ReleaseListing {
  readonly formId: string;
  readonly environments: readonly string[];
  readonly states: readonly {
    readonly environment: string;
    readonly version: number | null;
    readonly closed: boolean;
  }[];
  readonly releases: readonly {
    readonly environment: string;
    readonly version: number;
    readonly releasedAt: string | null;
    readonly releasedBy: string;
    readonly approvedBy: string | null;
    readonly fromEnvironment: string | null;
    readonly replacedVersion: number | null;
    readonly rollback: boolean;
    readonly closed: boolean;
  }[];
}

export type ListReleasesPort = (input: {
  readonly formId?: string | undefined;
  readonly limit: number;
}) => Promise<ReleaseListing>;

/** Staff data, not respondent data: a member's name and email may travel (Q11). */
export interface WorkspaceListing {
  readonly workspaces: readonly {
    readonly workspaceId: string;
    readonly name: string;
    readonly slug: string;
    readonly shared: boolean;
    readonly archived: boolean;
    readonly requireSecondApprover: boolean;
  }[];
}

export type ListWorkspacesPort = () => Promise<WorkspaceListing>;

export interface WorkspaceReport {
  readonly workspaceId: string;
  readonly name: string;
  readonly shared: boolean;
  readonly requireSecondApprover: boolean;
  readonly members: readonly {
    readonly userId: string;
    readonly email: string;
    readonly name: string;
    readonly role: string;
  }[];
  readonly accessGroups: readonly {
    readonly groupId: string;
    readonly name: string;
    readonly roles: readonly string[];
    readonly environments: readonly string[];
  }[];
}

export type ReadWorkspacePort = (input: {
  readonly workspaceId?: string | undefined;
}) => Promise<WorkspaceReport>;

/** The erasure log, which holds no answers: that is why it may be read (principle point 4). */
export interface ErasureListing {
  readonly environment: string;
  readonly erasures: readonly {
    readonly sessionId: string;
    readonly formId: string;
    readonly formVersion: number;
    readonly erasedAt: string | null;
    readonly reason: string;
  }[];
}

export type ListErasuresPort = (input: { readonly limit: number }) => Promise<ErasureListing>;

/** One session's tombstone in one form, for a caller who may read that form's responses. */
export interface TombstoneReport {
  readonly environment: string;
  readonly formId: string;
  readonly sessionId: string;
  readonly erased: boolean;
  readonly formVersion: number | null;
  readonly erasedAt: string | null;
  readonly reason: string | null;
}

export type ReadTombstonePort = (input: {
  readonly formId?: string | undefined;
  readonly sessionId: string;
}) => Promise<TombstoneReport>;

export interface FormSearchResult {
  readonly environment: string;
  readonly matched: number;
  readonly page: number;
  readonly forms: readonly {
    readonly formId: string;
    readonly slug: string;
    readonly title: string | null;
    readonly latestVersion: number | null;
    readonly releasedVersion: number | null;
    readonly closed: boolean;
  }[];
}

export type SearchFormsPort = (input: {
  readonly query?: string | undefined;
  readonly limit: number;
  readonly page: number;
}) => Promise<FormSearchResult>;

/** The permission cell a read tool declares, checked for the calling principal by the door. */
export interface ToolCell {
  readonly resource: string;
  readonly action: string;
}

/**
 * One turn's context: the screen's facts, the tools this caller's grants reach and the ports those tools
 * close over. The screen is context, not a limit: it supplies the facts and the default subject ids, and the
 * tool list is the caller's own permissions. {@link AssistContext} is the builder's own shape.
 */
export interface AgentContext {
  readonly screen: string;
  /** The screen's typed facts, already validated against its strict schema. */
  readonly facts: unknown;
  /** The ids a tool call takes when it names no subject of its own. */
  readonly defaults: {
    readonly formId?: string | undefined;
    readonly questionId?: string | undefined;
    readonly workspaceId?: string | undefined;
    readonly environment: string;
  };
  readonly conversation: readonly AssistTurn[];
  /** The server's own date as `YYYY-MM-DD`; a date bound the model works out needs it. */
  readonly today?: string;
  /** The date on the viewer's own clock, which is the one their screen writes dates in. */
  readonly viewerToday?: string;
  /** The instant on that same clock, which an expiry the model works out is counted from. */
  readonly viewerNow?: string;
  /** The zone the viewer reads both of those in, as an IANA name. */
  readonly viewerZone?: string;
  /** What the builder's browser reports measuring; unverified, so nothing branches on it. */
  readonly builderFacts?: BuilderFactsBody;
  readonly maxSteps: number;
  /** The tools this caller holds a cell for; the door refuses every other name. */
  readonly tools: readonly string[];
  /** The policy evaluator, closed over this caller. The port's own per-subject check is the limit. */
  readonly authorize: (cell: ToolCell) => Promise<void>;
  /** The screen's own form draft, for the preamble that asks for changes. */
  readonly draft?: FormDefinition;
  readonly questionLibrary?: QuestionLibraryPort;
  readonly validate?: ValidateDraftPort;
  readonly formDefinition?: FormDefinitionPort;
  readonly projectDraft?: ProjectDraftPort;
  /**
   * The read ports. Each one re-makes the grant check the matching screen's own read
   * makes, against the subject the call names rather than against the screen, including
   * the per-form and installation-wide checks the door's single cell cannot express.
   */
  readonly testRule?: TestRulePort;
  readonly diffFormVersions?: DiffFormVersionsPort;
  readonly countLinks?: CountLinksPort;
  readonly listLinks?: ListLinksPort;
  readonly listResponses?: ListResponsesPort;
  readonly countResponses?: CountResponsesPort;
  readonly deliveryStatus?: DeliveryStatusPort;
  readonly listWebhooks?: ListWebhooksPort;
  readonly countDeadLetters?: CountDeadLettersPort;
  readonly diffQuestionVersions?: DiffQuestionVersionsPort;
  readonly searchForms?: SearchFormsPort;
  readonly readForm?: ReadFormPort;
  readonly listFormVersions?: ListFormVersionsPort;
  readonly readQuestion?: ReadQuestionPort;
  readonly listQuestions?: ListQuestionsPort;
  readonly listReleases?: ListReleasesPort;
  readonly listWorkspaces?: ListWorkspacesPort;
  readonly readWorkspace?: ReadWorkspacePort;
  readonly listErasures?: ListErasuresPort;
  readonly readTombstone?: ReadTombstonePort;
  /** Absent for a caller who holds no action kind at all, which leaves the propose tool unoffered. */
  readonly propose?: ProposePort;
  /** The builder's edit and wizard ports; absent on every other screen. */
  readonly builder?: BuilderPort;
  /**
   * What the grant filter offered this caller, which is what narrows the propose tool's
   * advertised schema. Empty means this user changes nothing anywhere.
   */
  readonly offeredActionKinds?: readonly OfferedActionKind[];
}

/**
 * The builder's own half of a turn, present only on its screen and its form's own route.
 * Each member is present only for a caller the screen's evaluator allows it to.
 */
export interface BuilderPort {
  readonly formId: string;
  /** The open draft the turn starts from, which the edit tools change a copy of. */
  readonly draft: FormDefinition;
  /** The appearance the draft holds at turn start, which the appearance tool changes. */
  readonly appearance: Appearance | null;
  /**
   * Present for an Edit forms holder of the form's workspace. Called once, when the turn ends,
   * with each edit's op and the definition it produces.
   */
  readonly mintEdits?: (
    edits: readonly {
      readonly op: BuilderEditOp;
      readonly definition: FormDefinition;
      readonly appearance?: Appearance;
    }[],
  ) => Promise<{
    readonly turnId: string;
    readonly tokens: readonly string[];
  }>;
  /** Present for a Publish forms holder: where the wizard returns once the person leaves it. */
  readonly wizardReturnTo?: string;
  /**
   * Present for an Edit forms holder: checks a plan's library steps and their placements over
   * the draft as this turn left it, and signs the hold. It writes nothing and mints no card.
   */
  readonly hold?: (input: {
    readonly steps: readonly Omit<HeldStep, "n">[];
    readonly draft: FormDefinition;
  }) => Promise<HoldOutcome>;
  /** The held proposal the browser sent back, verified against its hold token. */
  readonly held?: readonly HeldStep[];
}

export type HoldOutcome =
  | {
      readonly ok: true;
      readonly held: HeldProposal;
      readonly targets: readonly HeldTarget[];
    }
  | { readonly ok: false; readonly reason: string };

/** One draft-scoped edit as the browser applies it, with the token its save carries. */
export interface BuilderEditEvent {
  readonly index: number;
  readonly op: BuilderEditOp;
  readonly token: string;
  readonly definition: FormDefinition;
  /** Present once a turn has changed the appearance: the save sends this with the definition. */
  readonly appearance?: Appearance;
}

/** A runtime array rather than a bare union so both halves of the contract stay enumerable in tests. */
export const ASSIST_ERROR_CODES = [
  "PROVIDER_ERROR",
  // Split from `PROVIDER_ERROR` on the SDK's own `isRetryable`, never on vendor text.
  "PROVIDER_REJECTED",
  "NO_PROPOSAL",
  "REFUSED",
  "LENGTH",
  "STEP_LIMIT",
] as const;

export type AssistErrorCode = (typeof ASSIST_ERROR_CODES)[number];

export type AssistEvent =
  /** `step` is a per-turn ordinal this slice assigns, never the provider's call id. */
  | {
      readonly type: "status";
      readonly phase: "thinking" | "tool";
      readonly tool?: string;
      readonly step?: number;
    }
  /** No error text travels: it would be assembled from model-supplied input. */
  | { readonly type: "tool-outcome"; readonly step: number; readonly outcome: "done" | "failed" }
  /** `segment` is the provider's text-segment id, so prose interleaves with timeline rows. */
  | { readonly type: "text"; readonly delta: string; readonly segment?: string }
  /** Provider reasoning summary, forwarded only under `summary`; never logged, stored or replayed. */
  | { readonly type: "reasoning"; readonly delta: string }
  | { readonly type: "reasoning-end" }
  /** A tool call outside the allowlist was refused server-side. */
  | { readonly type: "tool-rejected"; readonly tool: string }
  /**
   * One ordered plan, a single action being a plan of one step. The steps and their
   * arguments are the admin's to display; the token is what Confirm carries. Nothing has run.
   */
  | { readonly type: "plan"; readonly proposal: Proposal }
  /**
   * The builder's draft-scoped edits, in order, each with its own token: the browser applies
   * them through the draft save with no card. One per turn, at its end.
   */
  | {
      readonly type: "edits";
      readonly formId: string;
      readonly turnId: string;
      readonly edits: readonly BuilderEditEvent[];
    }
  /**
   * The builder's library steps, held rather than put on a card: the browser previews them and
   * asks for a card when the person chooses to save them. Nothing has run or been stored.
   */
  | {
      readonly type: "held-proposal";
      readonly formId: string;
      readonly held: HeldProposal;
      readonly targets: readonly HeldTarget[];
    }
  /** The agent asked the browser to open the publish wizard, which publishes nothing itself. */
  | { readonly type: "open-wizard"; readonly formId: string; readonly returnTo: string }
  | { readonly type: "error"; readonly code: AssistErrorCode; readonly message: string }
  /** Counts only, never content. */
  | {
      readonly type: "usage";
      readonly inputTokens: number;
      readonly outputTokens: number;
      readonly steps: number;
    };

/** The caller owns the `AbortSignal` so a disconnected client stops the upstream call. */
export interface DraftAssistant {
  assist(context: AgentContext, signal: AbortSignal): AsyncIterable<AssistEvent>;
}
