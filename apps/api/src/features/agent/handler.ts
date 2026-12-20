import { START_DRAFT_KIND } from "./actions/forms.js";
import type { RouteHandler } from "@hono/zod-openapi";

import {
  getDraft,
  getLatestPublishedVersion,
  listFormAgentActions,
  listQuestionVersions,
  listQuestions,
  listWorkspaces,
} from "@roonga/qcms-db";
import { getForm, getQuestion, getWorkspace } from "@roonga/qcms-db";
import type { QuestionRow, QuestionVersionRow } from "@roonga/qcms-db";
import {
  Appearance,
  parseFormId,
  parseQuestionId,
  type FormDefinition,
  type FormId,
  type QuestionId,
} from "@roonga/qcms-core";

import type { Deps } from "../../deps.js";
import { ApiError } from "../../errors.js";
import type { ApiEnv } from "../../openapi.js";
import {
  checkQuestionDefinition,
  createQuestionWithFirstDraft,
  requireUnusedQuestionId,
  type DefinitionRefusal,
} from "../questions/create.js";
import {
  requireFormDefinition,
  storeDraftDefinition,
  validateDraft,
  type PendingQuestionVersion,
  type PublishIssue,
} from "../forms/handler.js";
import { decideAccess, type Resource } from "../membership/policy.js";
import { PRODUCTION_ENVIRONMENT } from "../membership/policy.js";
import { holdsInstallationClaim, type ResolvedMembership } from "../membership/resolver.js";
import { ACCEPT_HEADER, ACCEPT_KIND, ADOPT_KIND, type AcceptRefusalCode } from "./accept-token.js";
import { admitAgentAccept, recordAgentAccept, verifyAgentAccept } from "./audit.js";
import { savedDraftPins } from "./draft-pins.js";
import {
  enabledActionKindFlags,
  mergeOffers,
  offeredActionKinds,
  offersNoAction,
} from "./grant-filter.js";
import { buildProposal, type StepSubject } from "./tools/propose.js";
import {
  AGENT_PROPOSE_TOOL_NAMES,
  AGENT_READ_TOOL_NAMES,
  BUILDER_EDIT_TOOLS,
  OPEN_WIZARD_TOOL,
  isClaimTool,
  isFixedTextTool,
  stagesForApplyDraft,
  toolCell,
  type AgentToolName,
} from "./tools/registry.js";
import { resolveWorkspaceForNewObject } from "../workspaces/resolve.js";
import { readPorts } from "./contexts/reads.js";
import {
  allowsCellIn,
  callerWorkspaces,
  forbidden,
  holdsCellIn,
  membershipIn,
  requireForm,
  resolveForm,
  resolveQuestion,
  workspacesHolding,
  workspacesHoldingOrNone,
  type ScreenBuildInput,
  type ScreenParams,
} from "./contexts/support.js";
import {
  FORM_AUTHORING_SCREENS,
  isFormSubtreeScreen,
  isScreenId,
  SCREENS,
  type ScreenId,
} from "./screens.js";
import { conversationRefusal, type BuilderFactsBody, type ConversationTurnBody } from "./schema.js";
import {
  BUILDER_SCREEN,
  DRAFT_EDIT_KINDS,
  draftStateDigest,
  mintTurnEditTokens,
} from "./edit-token.js";
import type {
  acceptProposalRoute,
  agentChangesRoute,
  assistRoute,
  heldCardRoute,
  screenAssistRoute,
} from "./route.js";
import {
  applyHeldPlacements,
  heldBlockingIssues,
  mintHeldProposal,
  requireHeldProposal,
  resolveHeldSteps,
  type HeldStep,
  type LibraryLookup,
} from "./held-proposal.js";
import type {
  AgentContext,
  AssistEvent,
  AssistTurn,
  BuilderPort,
  HoldOutcome,
  LibraryEntry,
} from "./types.js";

const fail = {
  noDraft: (): ApiError => new ApiError("NOT_FOUND", 404, "This form has no draft to work on yet"),
  formNotFound: (): ApiError => new ApiError("FORM_NOT_FOUND", 404, "No such form"),
  invalidId: (): ApiError => new ApiError("INVALID_ID", 400, "Malformed form id"),
  staleDraft: (): ApiError =>
    new ApiError(
      "DRAFT_STALE",
      409,
      "The draft changed since this conversation started; reload the builder and try again",
    ),
  unknownScreen: (): ApiError =>
    new ApiError(
      "UNKNOWN_SCREEN",
      400,
      "That screen is not in this deployment's screen registry, so there is no context to build.",
    ),
  screenOutsideForm: (): ApiError =>
    new ApiError(
      "SCREEN_NOT_IN_FORM",
      400,
      "This route is one form's own, so its turns name a screen of that form's subtree.",
    ),
  factOutsideForm: (): ApiError =>
    new ApiError(
      "FACT_NOT_IN_FORM",
      400,
      "This route is one form's own, so a builder fact names that form and no other.",
    ),
  resultNotAllowlisted: (reason: string): ApiError =>
    new ApiError("ACTION_RESULT_NOT_ALLOWED", 400, reason),
  /** The library or the draft moved since the turn held these steps; nothing was minted. */
  heldRefused: (reason: string): ApiError => new ApiError("HELD_PROPOSAL_REFUSED", 409, reason),
  /** Names which question, since a proposal card can list several. */
  proposedQuestionRefused: (questionId: string, issues: readonly DefinitionRefusal[]): ApiError =>
    new ApiError(
      "INVALID_QUESTION_DEFINITION",
      422,
      `Proposed question "${questionId}" was refused: ${issues[0]?.message ?? "the definition is invalid"} Nothing was saved.`,
      { questionId, issues },
    ),
};

/**
 * Published only: a question still in draft is not pinnable. Narrowed to the workspaces the
 * caller holds `question: read` in, as the library's own listing is: the tool is offered to
 * anyone holding that cell anywhere, so the read has to be the one their grants allow.
 */
function questionLibrary(input: ScreenBuildInput) {
  const deps = input.deps;
  return {
    async search(query: string | undefined, limit: number): Promise<readonly LibraryEntry[]> {
      const needle = query?.trim().toLowerCase();
      const workspaceIds = await workspacesHolding(input, {
        resource: "question",
        action: "read",
      });
      const summaries = await listQuestions(deps.databases.control, { workspaceIds });
      const candidates = summaries.filter(
        (q) =>
          needle === undefined ||
          needle === "" ||
          q.slug.toLowerCase().includes(needle) ||
          q.questionId.toLowerCase().includes(needle),
      );

      const entries: LibraryEntry[] = [];
      for (const candidate of candidates) {
        if (entries.length >= limit) break;
        const entry = await latestPublished(deps, candidate.questionId, candidate.slug);
        if (entry !== undefined) entries.push(entry);
      }
      return entries;
    },
  };
}

/** Picks the maximum rather than trusting the query helper's ordering, which is not its contract. */
async function latestPublished(
  deps: Deps,
  questionId: QuestionId,
  slug: string,
): Promise<LibraryEntry | undefined> {
  const versions = await listQuestionVersions(deps.databases.control, questionId);
  let newest: (typeof versions)[number] | undefined;
  for (const version of versions) {
    if (version.status !== "published") continue;
    if (newest === undefined || version.version > newest.version) newest = version;
  }
  if (newest === undefined) return undefined;
  return { questionId, slug, version: newest.version, definition: newest.definition };
}

function draftToken(updatedAt: Date): string {
  return updatedAt.toISOString();
}

/** The one screen that runs a staged draft, through the builder's own save. */
const APPLY_DRAFT_SCREEN: ScreenId = "/forms/[formId]";

function maxStepsFor(deps: Deps): number {
  return deps.config.agent.provider === "none" ? 1 : deps.config.agent.maxSteps;
}

/**
 * The turn's context: the screen's facts, the default subject ids a call takes when it
 * names none, and the ports behind every tool this caller's grants reach. The facts are
 * parsed rather than trusted, so an undeclared field fails here, not at the provider.
 */
async function buildScreenContext(args: {
  readonly deps: Deps;
  readonly screen: ScreenId;
  readonly build: ScreenBuildInput;
  readonly conversation: readonly AssistTurn[];
  /** The day on the viewer's own clock, where the browser sent one. */
  readonly viewerToday?: string | undefined;
  /** The instant and zone on that same clock, where the browser sent them. */
  readonly viewerNow?: string | undefined;
  readonly viewerZone?: string | undefined;
  /** The screen's own form draft, resolved after its cell check, for the preamble. */
  readonly draft?: () => Promise<FormDefinition | undefined>;
  /** The builder's ports, which only its form's own route builds. */
  readonly builder?: () => Promise<BuilderPort>;
  /** What the builder's browser measured, already bound to the route's form. */
  readonly builderFacts?: BuilderFactsBody | undefined;
}): Promise<AgentContext> {
  const screen = SCREENS[args.screen];
  const facts = screen.facts.parse(await screen.build(args.build));
  const draft = await args.draft?.();
  const reads = readPorts(args.build);
  const held = await callerWorkspaces(args.build);
  // Starting a draft is offered where the builder's own Start a new draft is: no draft open.
  const draftOpen = (facts as { readonly hasDraft?: unknown }).hasDraft !== false;
  const actions = actionPorts({
    deps: args.deps,
    build: args.build,
    screen: args.screen,
    held,
    withheld: draftOpen ? [START_DRAFT_KIND] : [],
  });
  const builder = await args.builder?.();
  return {
    screen: args.screen,
    facts,
    defaults: {
      formId: args.build.params.formId,
      questionId: args.build.params.questionId,
      workspaceId: args.build.params.workspaceId,
      environment: args.build.environment,
    },
    conversation: args.conversation,
    today: args.deps.clock.now().toISOString().slice(0, 10),
    ...(args.viewerToday === undefined ? {} : { viewerToday: args.viewerToday }),
    ...(args.viewerNow === undefined ? {} : { viewerNow: args.viewerNow }),
    ...(args.viewerZone === undefined ? {} : { viewerZone: args.viewerZone }),
    ...(args.builderFacts === undefined ? {} : { builderFacts: args.builderFacts }),
    maxSteps: maxStepsFor(args.deps),
    // The caller's own permissions, not the screen's: the whole point of the principle's
    // point 1 and point 5.
    tools: [
      ...grantedReadTools(args.build, args.screen, held),
      ...actions.tools,
      ...builderTools(builder),
    ],
    // The same evaluator the route middleware uses. It asks whether this caller holds the
    // cell on any subject at all; the port re-asks it on the subject the call names, and
    // that is the limit.
    authorize: async (cell) => {
      await Promise.resolve();
      if (
        !holdsCellIn(held, args.build.environment, { ...cell, resource: cell.resource as Resource })
      )
        throw forbidden(
          `This needs a grant carrying ${cell.resource}: ${cell.action} in some workspace. ` +
            "Your own grants are at GET /admin/me/access.",
        );
    },
    questionLibrary: questionLibrary(args.build),
    ...(draft === undefined ? {} : { draft }),
    ...reads,
    ...actions.ports,
    ...(builder === undefined ? {} : { builder }),
  };
}

/** The builder's edit and wizard tools, each offered only where its port was built. */
function builderTools(builder: BuilderPort | undefined): readonly AgentToolName[] {
  if (builder === undefined) return [];
  return [
    ...(builder.mintEdits === undefined
      ? []
      : (Object.keys(BUILDER_EDIT_TOOLS) as AgentToolName[])),
    ...(builder.wizardReturnTo === undefined ? [] : [OPEN_WIZARD_TOOL]),
  ];
}

/**
 * The read tools this caller holds a cell for. The screen decides one thing: a tool that
 * stages for the apply-draft card exists where that card does, since that screen runs it.
 */
function grantedReadTools(
  build: ScreenBuildInput,
  screen: ScreenId,
  held: readonly ResolvedMembership[],
): readonly AgentToolName[] {
  return AGENT_READ_TOOL_NAMES.filter((name) => {
    if (stagesForApplyDraft(name) && screen !== APPLY_DRAFT_SCREEN) return false;
    if (isFixedTextTool(name)) return true;
    if (isClaimTool(name)) return build.principal.claim;
    const cell = toolCell(name);
    if (cell === undefined) return true;
    return holdsCellIn(held, build.environment, {
      resource: cell.resource as Resource,
      action: cell.action,
    });
  });
}

/**
 * The propose tool's port and the kinds the grant filter offered this caller, across every
 * workspace they hold a grant in. A caller holding none gets neither the port nor the
 * tools, which is how "a read-only user is offered no write" is structural (point 1).
 */
function actionPorts(args: {
  readonly deps: Deps;
  readonly build: ScreenBuildInput;
  readonly screen: ScreenId;
  readonly held: readonly ResolvedMembership[];
  /** Kinds the screen's own state rules out, whatever the grants. */
  readonly withheld?: readonly string[];
}): {
  readonly tools: readonly AgentToolName[];
  readonly ports: Partial<Pick<AgentContext, "propose" | "offeredActionKinds">>;
} {
  const enabledFlags = enabledActionKindFlags(args.deps.config.flags);
  const offered = mergeOffers(
    args.held.map((membership) =>
      offeredActionKinds({
        memberRole: membership.memberRole,
        grants: membership.grants,
        environments: args.deps.databases.names,
        current: args.build.environment,
        screen: args.screen,
        enabledFlags,
      }),
    ),
  ).filter((offer) => !(args.withheld ?? []).includes(offer.kind));
  // Present with an empty list rather than absent, so the system prompt can say this user
  // changes nothing anywhere.
  if (offersNoAction(offered)) return { tools: [], ports: { offeredActionKinds: offered } };

  const named = args.build.params.formId;
  const parsedForm = named === undefined ? undefined : parseFormId(named);
  const screenForm = parsedForm?.ok === true ? parsedForm.value : undefined;
  const workspaceId = screenForm === undefined ? args.build.params.workspaceId : undefined;
  return {
    tools: AGENT_PROPOSE_TOOL_NAMES,
    ports: {
      offeredActionKinds: offered,
      propose: async (input) =>
        buildProposal({
          ...input,
          subject: args.build.principal.userId,
          appKey: args.deps.config.keys.app,
          current: args.build.environment,
          screen: args.screen,
          offered,
          enabledFlags,
          savedDraft: (formId) => savedDraftsFor(args.deps, formId),
          // The builder's edits carry no card, so a publish proposed there is held to the
          // draft as it stood when the card was put up.
          bindPublishToDraft: args.screen === BUILDER_SCREEN,
          subjectAllows: (request) => subjectAllows(args.build, request),
          questionIdTaken: (questionId) => questionIdTaken(args.deps, questionId),
          questionWorkspace: (request) => questionWorkspace(args.deps, request),
          requireSecondApprover: await secondApproverFor(args.deps, {
            formId: screenForm,
            workspaceId,
          }),
          productionEnvironment: PRODUCTION_ENVIRONMENT,
          formId: named,
          screenWorkspaceId: workspaceId,
          // A form screen names no workspace of its own; the form's is where its new questions
          // belong, and only where this caller holds it, so no other workspace's id is told.
          formWorkspaceId: FORM_AUTHORING_SCREENS.includes(args.screen)
            ? heldWorkspace(await formWorkspace(args.deps, screenForm), args.held)
            : undefined,
          workspaceNames: (ids) =>
            workspaceNamesFor(
              args.deps,
              ids.filter((id) => args.held.some((membership) => membership.workspaceId === id)),
            ),
          issuedAt: args.deps.clock.now(),
          validate: (definition, pending) => validateDraft(args.deps, definition, pending),
        }),
    },
  };
}

function heldWorkspace(
  workspaceId: string | undefined,
  held: readonly ResolvedMembership[],
): string | undefined {
  return held.some((membership) => membership.workspaceId === workspaceId)
    ? workspaceId
    : undefined;
}

async function formWorkspace(deps: Deps, formId: FormId | undefined): Promise<string | undefined> {
  if (formId === undefined) return undefined;
  return (await getForm(deps.databases.control, formId))?.workspaceId;
}

/**
 * The names of the workspaces a plan's own arguments name, so a card shows a name and not an id. The
 * caller passes only workspaces it holds a membership or grant in, so no other workspace's name is read.
 */
async function workspaceNamesFor(
  deps: Deps,
  workspaceIds: readonly string[],
): Promise<readonly { readonly workspaceId: string; readonly name: string }[]> {
  const rows = await listWorkspaces(deps.databases.control);
  return rows
    .filter((workspace) => workspaceIds.includes(workspace.id))
    .map((workspace) => ({ workspaceId: workspace.id, name: workspace.name }));
}

/**
 * A step's own cells on the subject it names, in the environment that step binds, through the
 * resolve-then-evaluate pair every read port uses. A subject an earlier step creates has no
 * workspace of its own yet, so the question becomes that step's own target workspace.
 */
export async function subjectAllows(
  build: ScreenBuildInput,
  request: {
    readonly cells: readonly { readonly resource: string; readonly action: string }[];
    readonly environment: string;
    readonly subject: StepSubject;
  },
): Promise<boolean> {
  const cells = request.cells.map((cell) => ({
    resource: cell.resource as Resource,
    action: cell.action,
  }));
  const subject = request.subject;
  if ("createdInWorkspace" in subject) {
    const target = await createdInWorkspace(build, subject.createdInWorkspace);
    if (target === undefined) return false;
    for (const cell of cells) {
      const held = await workspacesHoldingOrNone(build, {
        ...cell,
        environment: request.environment,
      });
      if (!held.includes(target)) return false;
    }
    return true;
  }
  try {
    const workspaceId = await subjectWorkspace(build, subject);
    for (const cell of cells) {
      const allowed = await allowsCellIn(build, {
        workspaceId,
        environment: request.environment,
        ...cell,
      });
      if (!allowed) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** The workspace a create lands in, resolved as its route resolves one it does not name. */
async function createdInWorkspace(
  build: ScreenBuildInput,
  named: string | undefined,
): Promise<string | undefined> {
  if (named !== undefined) return named;
  try {
    return await resolveWorkspaceForNewObject(build.deps.databases.control, undefined);
  } catch {
    return undefined;
  }
}

async function subjectWorkspace(
  build: ScreenBuildInput,
  subject: Exclude<StepSubject, { readonly createdInWorkspace: string | undefined }>,
): Promise<string> {
  if ("workspaceId" in subject) return subject.workspaceId;
  if ("formId" in subject) return (await resolveForm(build, subject.formId)).workspaceId;
  return (await resolveQuestion(build, subject.questionId)).workspaceId;
}

/**
 * Where a question step would write, for the propose-time pin gate: the workspace a
 * create names, or the owner of the question a save or a new version names. Only the
 * gate's own verdict is reported, so no workspace this caller lacks is named anywhere.
 */
async function questionWorkspace(
  deps: Deps,
  request: {
    readonly workspaceId?: string | undefined;
    readonly questionId?: string | undefined;
  },
): Promise<{ readonly workspaceId: string; readonly isShared: boolean } | undefined> {
  const named = request.workspaceId ?? (await questionOwner(deps, request.questionId));
  if (named === undefined) return undefined;
  const workspace = await getWorkspace(deps.databases.control, named);
  if (workspace === undefined) return undefined;
  return { workspaceId: named, isShared: workspace.isShared };
}

async function questionOwner(
  deps: Deps,
  questionId: string | undefined,
): Promise<string | undefined> {
  if (questionId === undefined) return undefined;
  const parsed = parseQuestionId(questionId);
  if (!parsed.ok) return undefined;
  return (await getQuestion(deps.databases.control, parsed.value))?.workspaceId;
}

/** R6's own question: an id used before is never reused, whatever its question's state. */
async function questionIdTaken(deps: Deps, questionId: string): Promise<boolean> {
  const parsed = parseQuestionId(questionId);
  if (!parsed.ok) return false;
  try {
    await requireUnusedQuestionId(deps.databases, parsed.value);
    return false;
  } catch {
    return true;
  }
}

/** The saved draft of whichever form the plan publishes, parsed rather than trusted. */
async function savedDraftsFor(deps: Deps, formId: string) {
  const parsed = parseFormId(formId);
  return parsed.ok ? savedDraftPins(deps, parsed.value) : undefined;
}

/**
 * ADR-41's two-person switch belongs to the workspace the act lands in. A plan proposed
 * from a screen with no subject names its form in the step's arguments, so the strictest
 * reading is taken: any workspace the caller may act in that requires it.
 */
async function secondApproverFor(
  deps: Deps,
  subject: { readonly formId: FormId | undefined; readonly workspaceId: string | undefined },
): Promise<boolean> {
  if (subject.formId !== undefined) {
    const form = await getForm(deps.databases.control, subject.formId);
    if (form === undefined) return true;
    return (
      (await getWorkspace(deps.databases.control, form.workspaceId))?.requireSecondApprover === true
    );
  }
  if (subject.workspaceId !== undefined) {
    return (
      (await getWorkspace(deps.databases.control, subject.workspaceId))?.requireSecondApprover ===
      true
    );
  }
  return (await listWorkspaces(deps.databases.control)).some(
    (workspace) => workspace.requireSecondApprover,
  );
}

function screenBuildInput(args: {
  readonly deps: Deps;
  readonly principal: { readonly userId: string; readonly claim: boolean };
  readonly environment: string;
  readonly params: ScreenParams;
  readonly conversationId: string | undefined;
  readonly visitId: string | undefined;
}): ScreenBuildInput {
  return {
    deps: args.deps,
    principal: args.principal,
    environment: args.environment,
    params: args.params,
    // A turn with no conversation id is deduplicated against nothing, so an audited read
    // writes its row every time rather than sharing a forged key.
    conversationId: args.conversationId ?? `turn:${crypto.randomUUID()}`,
    // A client that names no stay keeps the conversation-wide key it had before.
    visitId: args.visitId ?? "",
  };
}

const encoder = new TextEncoder();

function frame(event: AssistEvent): Uint8Array {
  return encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

/** Silence before a keep-alive comment, so an ingress idle timeout does not cut a long turn. */
export const ASSIST_HEARTBEAT_MS = 15_000;

const HEARTBEAT = ": keep-alive\n\n";

/** Relay events as an SSE body with a keep-alive comment per silent stretch; timing is injectable for tests. */
export function assistSseStream(args: {
  readonly events: AsyncIterable<AssistEvent>;
  readonly heartbeatMs: number;
  readonly onError: (error: unknown) => void;
  readonly onCancel: () => void;
}): ReadableStream<Uint8Array> {
  const { events, heartbeatMs, onError, onCancel } = args;
  return new ReadableStream<Uint8Array>({
    async start(stream) {
      let open = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const arm = (): void => {
        timer = setTimeout(() => {
          if (!open) return;
          stream.enqueue(encoder.encode(HEARTBEAT));
          arm();
        }, heartbeatMs);
      };

      arm();
      try {
        for await (const event of events) {
          clearTimeout(timer);
          stream.enqueue(frame(event));
          arm();
        }
      } catch (error) {
        onError(error);
        stream.enqueue(
          frame({
            type: "error",
            code: "PROVIDER_ERROR",
            message: "The assistant stopped unexpectedly.",
          }),
        );
      } finally {
        open = false;
        clearTimeout(timer);
        stream.close();
      }
    },
    cancel() {
      onCancel();
    },
  });
}

function assistStream(
  deps: Deps,
  ctx: AgentContext,
  controller: AbortController,
): ReadableStream<Uint8Array> {
  return assistSseStream({
    events: deps.draftAssistant.assist(ctx, controller.signal),
    heartbeatMs: ASSIST_HEARTBEAT_MS,
    onError: (error) => {
      deps.logger.error("draft assist stream failed", {
        reason: error instanceof Error ? error.name : "unknown",
      });
    },
    onCancel: () => {
      controller.abort();
    },
  });
}

/** The browser measures every fact, so each one is bound to the form the route names. */
function requireOwnFacts(
  facts: BuilderFactsBody | undefined,
  formId: FormId,
): BuilderFactsBody | undefined {
  if (facts === undefined) return undefined;
  const named = [facts.selection, facts.layout, facts.derivedTheme].flatMap((fact) =>
    fact === undefined ? [] : [fact.formId],
  );
  if (named.some((id) => id !== formId)) throw fail.factOutsideForm();
  return named.length === 0 ? undefined : facts;
}

export function makeAssistHandler(deps: Deps): RouteHandler<typeof assistRoute, ApiEnv> {
  return async (c) => {
    const parsedId = parseFormId(c.req.valid("param").id);
    if (!parsedId.ok) throw fail.invalidId();
    const formId: FormId = parsedId.value;

    const body = c.req.valid("json");
    requireAllowedTurns(body.conversation);

    // Falls back to the latest published version, as the builder's own read does;
    // without it a freshly published form would 404 while the builder shows a draft.
    const draftRow = await getDraft(deps.databases.control, formId);
    const published = await getLatestPublishedVersion(deps.databases.control, formId);
    let definition: FormDefinition;
    if (draftRow === undefined) {
      if (published === undefined) throw fail.noDraft();
      definition = published.definition;
    } else {
      definition = draftRow.definition;
      if (body.clientState !== undefined && body.clientState !== draftToken(draftRow.updatedAt)) {
        throw fail.staleDraft();
      }
    }

    // This route is the builder's own, so a turn that names no screen is a turn on the
    // builder, and a named screen has to be one of this form's subtree.
    const screen = requireScreen(body.screen ?? "/forms/[formId]");
    if (!isFormSubtreeScreen(screen)) throw fail.screenOutsideForm();
    // The model reads a held proposal only once its token has vouched for every byte of it.
    const held =
      body.proposed === undefined || screen !== BUILDER_SCREEN
        ? undefined
        : await requireHeldProposal(deps, body.proposed, {
            sub: callerOf(c).userId,
            sid: c.get("adminPrincipal")?.sessionId,
            formId,
          });

    const builderFacts =
      screen === BUILDER_SCREEN ? requireOwnFacts(body.builderFacts, formId) : undefined;

    const controller = new AbortController();

    c.req.raw.signal.addEventListener("abort", () => {
      controller.abort();
    });

    const build = screenBuildInput({
      deps,
      principal: callerOf(c),
      environment: deps.databases.forRequest(c.get("requestEnvironment")).environment,
      // The form the route names wins over anything a body says, so a turn cannot ask
      // about another form.
      params: { ...(body.params ?? {}), formId },
      conversationId: body.conversationId,
      visitId: body.visitId,
    });
    const ctx = await buildScreenContext({
      deps,
      screen,
      conversation: body.conversation,
      viewerToday: body.viewerToday,
      viewerNow: body.viewerNow,
      viewerZone: body.viewerZone,
      draft: () => Promise.resolve(definition),
      build,
      builderFacts,
      ...(screen === BUILDER_SCREEN
        ? {
            builder: () =>
              builderPort({
                deps,
                build,
                formId,
                draft: definition,
                appearance:
                  draftRow === undefined
                    ? (published?.appearance ?? null)
                    : (draftRow.appearance ?? null),
                startRevision: draftRow?.revision ?? 0,
                baseVersion: published?.version ?? 0,
                held,
                sessionId: c.get("adminPrincipal")?.sessionId,
                draftOpen: draftRow !== undefined,
              }),
          }
        : {}),
    });

    return new Response(assistStream(deps, ctx, controller), {
      status: 200,
      headers: sseHeaders(),
    });
  };
}

/**
 * The builder's ports, each decided by the evaluator the route middleware uses, against the
 * form's own workspace: the edits for an Edit forms holder, and the wizard for a Publish forms
 * holder in any environment this deployment runs, since the wizard chooses where it lands.
 */
/** The stored appearance as the tools read it, or none where the draft carries nothing valid. */
function appearanceOf(raw: unknown): Appearance | null {
  const parsed = Appearance.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

async function builderPort(args: {
  readonly deps: Deps;
  readonly build: ScreenBuildInput;
  readonly formId: FormId;
  readonly draft: FormDefinition;
  /** The appearance the draft holds at turn start, which no builder edit changes. */
  readonly appearance: unknown;
  readonly startRevision: number;
  readonly baseVersion: number;
  /** The held proposal the browser sent, already checked against its hold token. */
  readonly held?: readonly HeldStep[] | undefined;
  /** The admin session the turn rides on, which a hold it signs is bound to. */
  readonly sessionId?: string | undefined;
  /** False where the builder shows the newest version: nothing is edited until a draft is started. */
  readonly draftOpen: boolean;
}): Promise<BuilderPort> {
  const { workspaceId } = await requireForm(args.build);
  const membership = await membershipIn(args.build, workspaceId);
  const allows = (action: string, environment?: string): boolean =>
    decideAccess({
      memberRole: membership.memberRole,
      grants: membership.grants,
      request: {
        resource: "form",
        action,
        ...(environment === undefined ? {} : { environment }),
      },
    }).allowed;
  const subject = args.build.principal.userId;
  const port: BuilderPort = {
    formId: args.formId,
    draft: args.draft,
    appearance: appearanceOf(args.appearance),
  };
  return {
    ...port,
    ...(args.held === undefined ? {} : { held: args.held }),
    ...(allows("write") && args.draftOpen
      ? {
          mintEdits: async (edits) =>
            mintTurnEditTokens(args.deps.config.keys.app, {
              sub: subject,
              formId: args.formId,
              baseVersion: args.baseVersion,
              startRevision: args.startRevision,
              edits: await Promise.all(
                edits.map(async ({ op, definition, appearance }) => ({
                  op,
                  post: await draftStateDigest({
                    definition,
                    appearance: appearance ?? args.appearance,
                  }),
                })),
              ),
              issuedAt: args.deps.clock.now(),
            }),
        }
      : {}),
    // A hold is bound to the session it was made in, so a request riding on none holds nothing.
    ...(allows("write") && args.sessionId !== undefined
      ? {
          hold: (input: Parameters<NonNullable<BuilderPort["hold"]>>[0]) =>
            holdLibrarySteps({
              deps: args.deps,
              sub: subject,
              sid: args.sessionId ?? "",
              formId: args.formId,
              steps: input.steps,
              draft: input.draft,
            }),
        }
      : {}),
    ...(args.deps.databases.names.some((environment) => allows("publish", environment))
      ? { wizardReturnTo: `/forms/${args.formId}/build` }
      : {}),
  };
}

/** The stored versions of one question, oldest first, as the held steps are resolved against them. */
export function libraryLookup(deps: Deps): LibraryLookup {
  return async (questionId) =>
    (await listQuestionVersions(deps.databases.control, questionId))
      .map((row) => ({ version: row.version, status: row.status, definition: row.definition }))
      .sort((a, b) => a.version - b.version);
}

/** The issues placing the held questions adds to the draft, which the hold is refused for. */
async function placedIssues(
  deps: Deps,
  draft: FormDefinition,
  placed: FormDefinition,
  pending: readonly PendingQuestionVersion[],
): Promise<readonly PublishIssue[]> {
  const before = await validateDraft(deps, draft);
  const after = await validateDraft(deps, placed, pending);
  return heldBlockingIssues(after.issues, before.issues);
}

function stepLabel(n: number): string {
  return `Step ${String(n + 1)}`;
}

/**
 * The held proposal's own check, over the draft as the turn left it: each placement fits, and
 * the placed draft validates with the held versions pending, unsaved pins aside. Then the hold
 * is signed for the admin session's absolute lifetime.
 */
async function holdLibrarySteps(args: {
  readonly deps: Deps;
  readonly sub: string;
  readonly sid: string;
  readonly formId: FormId;
  readonly steps: readonly Omit<HeldStep, "n">[];
  readonly draft: FormDefinition;
}): Promise<HoldOutcome> {
  const steps = args.steps.map((step, n) => ({ ...step, n }));
  const resolved = await resolveHeldSteps(steps, libraryLookup(args.deps));
  if (!resolved.ok) return { ok: false, reason: `${stepLabel(resolved.n)}: ${resolved.reason}` };
  const placed = applyHeldPlacements(args.draft, steps, resolved.targets);
  if (!placed.ok) {
    return { ok: false, reason: `${stepLabel(placed.n)}'s placement: ${placed.reason}` };
  }
  const blocking = await placedIssues(args.deps, args.draft, placed.definition, resolved.pending);
  if (blocking.length > 0) {
    return {
      ok: false,
      reason:
        "With these questions placed, the draft has a problem: " +
        `${blocking.map((issue) => issue.message).join(" ")} Fix the plan and propose it again.`,
    };
  }
  const held = await mintHeldProposal(args.deps.config.keys.app, {
    sub: args.sub,
    sid: args.sid,
    formId: args.formId,
    steps: args.steps,
    issuedAt: args.deps.clock.now(),
    ttlMs: args.deps.config.adminSession.maxAgeMs,
  });
  return { ok: true, held, targets: resolved.targets };
}

function sseHeaders(): Record<string, string> {
  return {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    // Proxies that buffer would defeat the point of streaming progress.
    "x-accel-buffering": "no",
  };
}

function requireAllowedTurns(conversation: readonly ConversationTurnBody[]): void {
  const refusal = conversationRefusal(conversation);
  if (refusal !== undefined) throw fail.resultNotAllowlisted(refusal);
}

function requireScreen(raw: string): ScreenId {
  if (!isScreenId(raw)) throw fail.unknownScreen();
  return raw;
}

function callerOf(c: {
  get(key: "adminPrincipal"): { readonly userId: string; readonly role: string } | undefined;
}): { readonly userId: string; readonly claim: boolean } {
  const principal = c.get("adminPrincipal");
  if (principal === undefined) {
    throw new ApiError("unauthorized", 401, "Admin authentication required");
  }
  return { userId: principal.userId, claim: holdsInstallationClaim(principal.role) };
}

/**
 * The turn for a screen with no form in its route. One screen id, one context builder, one door: the
 * caller's grants decide what this turn may read, and the builder checks its own permission cell before it
 * reads the facts.
 */
export function makeScreenAssistHandler(
  deps: Deps,
): RouteHandler<typeof screenAssistRoute, ApiEnv> {
  return async (c) => {
    const body = c.req.valid("json");
    requireAllowedTurns(body.conversation);
    const screen = requireScreen(body.screen);

    const controller = new AbortController();
    c.req.raw.signal.addEventListener("abort", () => {
      controller.abort();
    });

    const build = screenBuildInput({
      deps,
      principal: callerOf(c),
      environment: deps.databases.forRequest(c.get("requestEnvironment")).environment,
      params: body.params ?? {},
      conversationId: body.conversationId,
      visitId: body.visitId,
    });
    const ctx = await buildScreenContext({
      deps,
      screen,
      conversation: body.conversation,
      viewerToday: body.viewerToday,
      viewerNow: body.viewerNow,
      viewerZone: body.viewerZone,
      build,
      ...(build.params.formId === undefined ? {} : { draft: () => screenDraft(deps, build) }),
    });

    return new Response(assistStream(deps, ctx, controller), {
      status: 200,
      headers: sseHeaders(),
    });
  };
}

/**
 * The working definition of the form the screen names, for the preamble that asks for
 * changes. Every read and every verb resolves its own subject through its port, so this is
 * the screen's default and nothing more.
 */
async function screenDraft(
  deps: Deps,
  build: ScreenBuildInput,
): Promise<FormDefinition | undefined> {
  const { formId } = await requireForm(build);
  const draftRow = await getDraft(deps.databases.control, formId);
  return (
    draftRow?.definition ??
    (await getLatestPublishedVersion(deps.databases.control, formId))?.definition
  );
}

/** Derived so the operator can predict it; a collision is a clean 409, not a mangled name. */
function slugFor(questionId: string): string {
  return questionId.replace(/^q_/, "").replace(/_/g, "-");
}

/** Read positionally: the value failed to parse, so there is no kernel-blessed id to quote. */
function proposedIdOf(value: unknown): string {
  const id = (value as { questionId?: unknown } | null)?.questionId;
  return typeof id === "string" && id !== "" ? id : "(unnamed)";
}

type CreatedQuestion = { question: QuestionRow; version: QuestionVersionRow };

function codeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : "UNKNOWN";
}

/**
 * Every refusal takes this path, so one event name counts them together and tells them apart by `reason`.
 * Ids and codes only, never the definition itself.
 */
function logRefusal(
  deps: Deps,
  formId: FormId,
  questionId: string,
  code: string,
  issues: readonly DefinitionRefusal[],
): void {
  deps.logger.warn("agent proposal refused", {
    formId,
    questionId,
    code,
    issues: issues.map((issue) => issue.code),
  });
}

/**
 * One transaction over the questions and the draft, so a draft never pins a question
 * whose creation failed and no compensating delete is needed. Kernel and
 * authoring-boundary validation run first, so a refusal costs no database work.
 */
export function makeAcceptProposalHandler(
  deps: Deps,
): RouteHandler<typeof acceptProposalRoute, ApiEnv> {
  return async (c) => {
    const parsedId = parseFormId(c.req.valid("param").id);
    if (!parsedId.ok) throw fail.invalidId();
    const formId: FormId = parsedId.value;

    const actor = callerOf(c).userId;
    const logAcceptRefused = (code: AcceptRefusalCode) => {
      deps.logger.warn("agent accept refused", { code });
    };
    const accept = await verifyAgentAccept(c.req.header(ACCEPT_HEADER), {
      appKey: deps.config.keys.app,
      now: deps.clock.now(),
      actor,
      formId,
      log: logAcceptRefused,
    });

    const body = c.req.valid("json");
    const definition = requireFormDefinition(body.definition);

    const proposed = body.newQuestions.map((entry) => {
      const checked = checkQuestionDefinition(entry.definition);
      if (!checked.ok) {
        const questionId = proposedIdOf(entry.definition);
        logRefusal(deps, formId, questionId, "INVALID_QUESTION_DEFINITION", checked.issues);
        throw fail.proposedQuestionRefused(questionId, checked.issues);
      }
      return {
        definition: checked.definition,
        slug: entry.slug ?? slugFor(checked.definition.questionId),
      };
    });

    // Outside the transaction because these reads are on the environment pools and a
    // transaction is one connection (ADR-40).
    for (const question of proposed) {
      try {
        await requireUnusedQuestionId(deps.databases, question.definition.questionId);
      } catch (error) {
        logRefusal(deps, formId, question.definition.questionId, codeOf(error), []);
        throw error;
      }
    }

    // The form's own workspace is the only one whose questions this form may newly pin
    // without the publish rule refusing them (ADR-41).
    const form = await getForm(deps.databases.control, formId);
    if (form === undefined) throw fail.formNotFound();
    const site = { accept, actor, workspaceId: form.workspaceId, log: logAcceptRefused };

    const stored = await deps.databases.control.transaction(async (tx) => {
      await admitAgentAccept(tx, site, formId);
      const created: CreatedQuestion[] = [];
      for (const question of proposed) {
        // Sequential: these share one connection handle, and a collision must name its question.
        try {
          created.push(
            await createQuestionWithFirstDraft(tx, {
              ...question,
              workspaceId: form.workspaceId,
            }),
          );
        } catch (error) {
          // Logged here rather than in `create.ts`, which stays loggerless for its other caller.
          logRefusal(deps, formId, question.definition.questionId, codeOf(error), []);
          throw error;
        }
      }
      const draft = await storeDraftDefinition(tx, formId, definition, true);
      await recordAgentAccept(tx, site, draft, deps.clock.now());
      return { created, draft };
    });

    deps.logger.info("agent proposal accepted", {
      formId,
      createdQuestions: stored.created.length,
    });

    // After the commit, so it sees the drafts this accept just created.
    const { issues, warnings } = await validateDraft(deps, definition);

    return c.json(
      {
        draft: definition,
        issues,
        warnings: [...warnings],
        agentAssisted: stored.draft.agentAssisted,
        appearance: stored.draft.appearance,
        updatedAt: stored.draft.updatedAt.toISOString(),
        createdQuestions: stored.created.map(({ question, version }) => ({
          questionId: question.questionId,
          slug: question.slug,
          version: version.version,
          // Always a draft: accept creates, it never publishes (ADR-25).
          status: "draft" as const,
        })),
      },
      200,
    );
  };
}

/**
 * The card for a held proposal, minted outside any model turn from the hold token alone. It
 * repeats every propose-time check against the library and the draft as they stand now, and
 * returns an ordinary plan card and one edit token per placement. It writes nothing.
 */
export function makeHeldCardHandler(deps: Deps): RouteHandler<typeof heldCardRoute, ApiEnv> {
  return async (c) => {
    const parsedId = parseFormId(c.req.valid("param").id);
    if (!parsedId.ok) throw fail.invalidId();
    const formId: FormId = parsedId.value;
    const principal = callerOf(c);
    const steps = await requireHeldProposal(deps, c.req.valid("json").proposed, {
      sub: principal.userId,
      sid: c.get("adminPrincipal")?.sessionId,
      formId,
    });

    const draftRow = await getDraft(deps.databases.control, formId);
    if (draftRow === undefined) throw fail.noDraft();
    const build = screenBuildInput({
      deps,
      principal,
      environment: deps.databases.forRequest(c.get("requestEnvironment")).environment,
      params: { formId },
      conversationId: undefined,
      visitId: undefined,
    });
    const held = await callerWorkspaces(build);
    const propose = actionPorts({ deps, build, screen: BUILDER_SCREEN, held }).ports.propose;
    if (propose === undefined) throw forbidden("This user may not save questions to the library.");
    const outcome = await propose({
      steps: steps.map(({ kind, args }) => ({ kind, args })),
      proposalsThisTurn: 0,
    });
    if (!outcome.ok) throw fail.heldRefused(outcome.reason);

    const resolved = await resolveHeldSteps(steps, libraryLookup(deps));
    if (!resolved.ok) throw fail.heldRefused(`${stepLabel(resolved.n)}: ${resolved.reason}`);
    const placed = applyHeldPlacements(draftRow.definition, steps, resolved.targets);
    if (!placed.ok) {
      throw fail.heldRefused(`${stepLabel(placed.n)}'s placement: ${placed.reason}`);
    }
    const blocking = await placedIssues(
      deps,
      draftRow.definition,
      placed.definition,
      resolved.pending,
    );
    if (blocking.length > 0) {
      throw fail.heldRefused(blocking.map((issue) => issue.message).join(" "));
    }

    const published = await getLatestPublishedVersion(deps.databases.control, formId);
    const appearance = draftRow.appearance ?? null;
    const minted = await mintTurnEditTokens(deps.config.keys.app, {
      sub: principal.userId,
      formId,
      baseVersion: published?.version ?? 0,
      startRevision: draftRow.revision,
      edits: await Promise.all(
        placed.edits.map(async (edit) => ({
          op: edit.op,
          post: await draftStateDigest({ definition: edit.definition, appearance }),
        })),
      ),
      issuedAt: deps.clock.now(),
    });

    const body = {
      proposal: outcome.proposal,
      steps: steps.map((step) => step.n),
      placements: {
        formId,
        turnId: minted.turnId,
        edits: placed.edits.map((edit, index) => {
          const target = resolved.targets.find((entry) => entry.n === edit.n);
          return {
            index,
            op: edit.op,
            token: minted.tokens[index] ?? "",
            definition: edit.definition,
            step: edit.n,
            added: steps.some(
              (step) =>
                step.n === edit.n &&
                edit.op === "question" &&
                step.placement !== undefined &&
                !("repin" in step.placement),
            ),
            questionId: target?.questionId ?? "",
            version: target?.version ?? 0,
          };
        }),
      },
    };
    // Serialised as the `plan` event is, which drops the members a card leaves unset.
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  };
}

/** The card kinds that save a whole draft, which the wizard counts with the card-less edits. */
const DRAFT_CHANGE_KINDS: readonly string[] = [
  ...DRAFT_EDIT_KINDS,
  "form.saveDraft",
  ACCEPT_KIND,
  ADOPT_KIND,
];

/** The kinds whose `detail` is the draft revision they left. */
const REVISION_KINDS: readonly string[] = [...DRAFT_EDIT_KINDS, ACCEPT_KIND, ADOPT_KIND];

function revisionOf(kind: string, detail: string | null): number | null {
  if (!REVISION_KINDS.includes(kind) || detail === null || !/^\d{1,10}$/u.test(detail)) return null;
  return Number.parseInt(detail, 10);
}

/**
 * What the agent changed since a human last reviewed the form, which is its newest
 * publish: the wizard diffs `base` against `draft`. Read from the audit rows alone, never
 * from the draft row's `agentAssisted` flag.
 */
export function makeAgentChangesHandler(
  deps: Deps,
): RouteHandler<typeof agentChangesRoute, ApiEnv> {
  return async (c) => {
    const parsedId = parseFormId(c.req.valid("param").id);
    if (!parsedId.ok) throw fail.invalidId();
    const formId: FormId = parsedId.value;
    const control = deps.databases.control;
    if ((await getForm(control, formId)) === undefined) throw fail.formNotFound();

    const base = await getLatestPublishedVersion(control, formId);
    const draft = await getDraft(control, formId);
    const rows = await listFormAgentActions(control, formId, {
      kinds: DRAFT_CHANGE_KINDS,
      after: base?.publishedAt,
    });

    return c.json(
      {
        formId,
        base:
          base === undefined
            ? null
            : {
                version: base.version,
                publishedAt: base.publishedAt.toISOString(),
                definition: base.definition,
                appearance: base.appearance ?? null,
              },
        draft:
          draft === undefined
            ? null
            : {
                revision: draft.revision,
                definition: draft.definition,
                appearance: draft.appearance ?? null,
              },
        agentAssisted: rows.length > 0,
        changes: rows.map((row) => ({
          kind: row.kind,
          revision: revisionOf(row.kind, row.detail),
          confirmedAt: row.confirmedAt.toISOString(),
        })),
      },
      200,
    );
  };
}
