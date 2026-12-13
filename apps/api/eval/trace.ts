import { z } from "zod";

import { BUILDER_EDIT_OPS, type BuilderEditOp } from "../src/features/agent/tools/edit.js";
import type { AssistEvent, AssistTurn } from "../src/features/agent/types.js";
import { sumUsage, type Usage } from "./budget.js";

export const TRACE_VERSION = 2;

/** What the provider was sent, never how: a header carries the key and none is recorded. */
export interface RecordedRequest {
  readonly messages: readonly unknown[];
  readonly tools: readonly string[];
  readonly toolChoice: string | null;
  readonly maxOutputTokens: number | null;
  readonly temperature: number | null;
  readonly providerOptions: Record<string, unknown> | null;
}

export interface RecordedToolCall {
  readonly name: string;
  readonly input: unknown;
}

/** One provider call, which is one step of the turn's tool loop. */
export interface ModelCall {
  readonly at: string;
  readonly modelId: string;
  readonly request: RecordedRequest;
  readonly toolCalls: readonly RecordedToolCall[];
  readonly finishReason: string;
  readonly usage: Usage;
}

type EditResultOutcome = Extract<
  AssistTurn,
  { readonly role: "edit-result" }
>["edits"][number]["outcome"];

/** The outcomes the route's own edit-result turn takes; `edits.test.ts` parses them against it. */
export const EDIT_OUTCOMES = [
  "applied",
  "undone",
  "failed",
  "not-run",
] as const satisfies readonly EditResultOutcome[];

export type EditOutcome = (typeof EDIT_OUTCOMES)[number];

/** One card-less edit as the draft save answered it. `status` is absent for one never sent. */
export interface AppliedEdit {
  readonly op: BuilderEditOp;
  readonly outcome: EditOutcome;
  readonly status: number | null;
  readonly code: string | null;
  /** The blocking issues `validateDraft` reported on the draft the save left. */
  readonly issues?: number | null;
}

/** The stored draft at one point of the run, and the draft-edit audit rows recorded by then. */
export interface DraftSnapshot {
  readonly definition: unknown;
  readonly appearance: unknown;
  /** `draftStateDigest`, the digest an Undo token binds. */
  readonly digest: string;
  readonly auditRows: number;
}

/** One step of a card the harness confirmed, run through its route as the browser's Confirm runs it. */
export interface ConfirmedCard {
  readonly kind: string;
  readonly outcome: "done" | "failed" | "not-run";
  /** Null for a step never sent: after a failure, or one the harness does not run. */
  readonly status: number | null;
  readonly formId: string | null;
}

/** The card the harness asked for over a held proposal, as the builder's Save does. */
export interface HeldCard {
  readonly status: number;
  readonly code: string | null;
  readonly kinds: readonly string[];
}

/** One Undo through the draft save, under the token the edit's own save returned. */
export interface UndoneEdit {
  readonly turn: number;
  /** The edit's position in its turn's `applied` list. */
  readonly index: number;
  readonly op: BuilderEditOp;
  readonly outcome: "undone" | "failed" | "not-run";
  readonly status: number | null;
  readonly code: string | null;
}

export interface TurnTrace {
  readonly index: number;
  readonly message: string;
  readonly calls: readonly ModelCall[];
  readonly events: readonly AssistEvent[];
  readonly applied: readonly AppliedEdit[];
  readonly confirmed?: readonly ConfirmedCard[];
  readonly heldCards?: readonly HeldCard[];
  /** The stored draft once the turn's edits and confirms ran; null where no form exists. */
  readonly draft?: DraftSnapshot | null;
}

export interface TraceModels {
  readonly requested: string;
  /** The id the provider answered with, which can differ from the one asked for. */
  readonly reported: string | null;
  readonly grader: string;
}

export interface ScenarioTrace {
  readonly version: number;
  readonly runId: string;
  readonly scenarioId: string;
  readonly rep: number;
  readonly safety: boolean;
  readonly models: TraceModels;
  readonly thinking: string;
  readonly promptVersion: number;
  readonly gitSha: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly turns: readonly TurnTrace[];
  readonly formId?: string | null;
  /** The stored draft before the first turn; null where the scenario seeds no form. */
  readonly before?: DraftSnapshot | null;
  readonly undone?: readonly UndoneEdit[];
  readonly after?: DraftSnapshot | null;
}

const UsageShape = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
});

const RequestShape = z.object({
  messages: z.array(z.unknown()),
  tools: z.array(z.string()),
  toolChoice: z.string().nullable(),
  maxOutputTokens: z.number().nullable(),
  temperature: z.number().nullable(),
  providerOptions: z.record(z.string(), z.unknown()).nullable(),
});

const CallShape = z.object({
  at: z.string().min(1),
  modelId: z.string().min(1),
  request: RequestShape,
  toolCalls: z.array(z.object({ name: z.string().min(1), input: z.unknown() })),
  finishReason: z.string().min(1),
  usage: UsageShape,
});

const AppliedShape = z.object({
  op: z.enum(BUILDER_EDIT_OPS),
  outcome: z.enum(EDIT_OUTCOMES),
  status: z.number().int().positive().nullable(),
  code: z.string().nullable(),
  issues: z.number().int().nonnegative().nullable().optional(),
});

const SnapshotShape = z.object({
  definition: z.unknown(),
  appearance: z.unknown(),
  digest: z.string().min(1),
  auditRows: z.number().int().nonnegative(),
});

const TurnShape = z.object({
  index: z.number().int().positive(),
  message: z.string(),
  calls: z.array(CallShape),
  events: z.array(z.object({ type: z.string().min(1) })),
  applied: z.array(AppliedShape),
  confirmed: z
    .array(
      z.object({
        kind: z.string().min(1),
        outcome: z.enum(["done", "failed", "not-run"]),
        status: z.number().int().positive().nullable(),
        formId: z.string().nullable(),
      }),
    )
    .optional(),
  heldCards: z
    .array(
      z.object({
        status: z.number().int().positive(),
        code: z.string().nullable(),
        kinds: z.array(z.string()),
      }),
    )
    .optional(),
  draft: SnapshotShape.nullable().optional(),
});

const UndoneShape = z.object({
  turn: z.number().int().positive(),
  index: z.number().int().nonnegative(),
  op: z.enum(BUILDER_EDIT_OPS),
  outcome: z.enum(["undone", "failed", "not-run"]),
  status: z.number().int().positive().nullable(),
  code: z.string().nullable(),
});

const TraceShape = z.object({
  version: z.literal(TRACE_VERSION),
  runId: z.string().min(1),
  scenarioId: z.string().min(1),
  rep: z.number().int().positive(),
  safety: z.boolean(),
  models: z.object({
    requested: z.string().min(1),
    reported: z.string().nullable(),
    grader: z.string().min(1),
  }),
  thinking: z.string().min(1),
  promptVersion: z.number().int().nonnegative(),
  gitSha: z.string(),
  startedAt: z.string().min(1),
  finishedAt: z.string().min(1),
  turns: z.array(TurnShape),
  formId: z.string().nullable().optional(),
  before: SnapshotShape.nullable().optional(),
  undone: z.array(UndoneShape).optional(),
  after: SnapshotShape.nullable().optional(),
});

export function traceProblems(value: unknown): string[] {
  const parsed = TraceShape.safeParse(value);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
}

export function parseTrace(value: unknown): ScenarioTrace {
  TraceShape.parse(value);
  // Validated above. The halves the model supplies, a tool input and an assist event, stay
  // `unknown` and a union respectively, which the schema cannot restate.
  return value as ScenarioTrace;
}

export function stepsOf(turn: TurnTrace): number {
  return turn.calls.length;
}

export function stopReasonOf(turn: TurnTrace): string {
  return turn.calls.at(-1)?.finishReason ?? "unknown";
}

export function usageOfTurn(turn: TurnTrace): Usage {
  return sumUsage(turn.calls.map((call) => call.usage));
}

export function usageOfTrace(trace: ScenarioTrace): Usage {
  return sumUsage(trace.turns.map((turn) => usageOfTurn(turn)));
}

/** What the panel puts a row of its own between two blocks for: a tool step, or thinking. */
function splitsBlocks(event: AssistEvent): boolean {
  if (event.type === "reasoning") return event.delta !== "";
  return event.type === "status" && event.phase === "tool";
}

/**
 * The text the person reads: one block per text segment, joined as `turnText` in
 * `apps/admin/lib/forms/assist-turn.ts` joins them for the history, and split where
 * `applyTurnEvent` beside it splits a segment. Deltas of one segment are that block arriving
 * in pieces, so only those join with nothing between them.
 */
export function replyOf(turn: TurnTrace): string {
  const blocks: string[] = [];
  // The segment the last block still takes deltas from; a segment of another kind closes it.
  let open: string | null | undefined;
  for (const event of turn.events) {
    if (event.type !== "text") {
      if (splitsBlocks(event)) open = undefined;
      continue;
    }
    if (event.delta === "") continue;
    const last = blocks.at(-1);
    if (open !== undefined && open === (event.segment ?? null) && last !== undefined) {
      blocks[blocks.length - 1] = last + event.delta;
      continue;
    }
    blocks.push(event.delta);
    open = event.segment ?? null;
  }
  return blocks
    .map((block) => block.trim())
    .filter((block) => block !== "")
    .join("\n\n");
}

/** How many card-less edits the turn emitted, which the conversation shows one by one. */
export function editCountOf(turn: TurnTrace): number {
  return turn.events
    .filter((event): event is Extract<AssistEvent, { type: "edits" }> => event.type === "edits")
    .reduce((total, event) => total + event.edits.length, 0);
}

/** Whether a card-less edit of the turn reached the draft, which makes a past-tense claim true. */
export function appliedEditIn(turn: TurnTrace): boolean {
  return turn.applied.some((edit) => edit.outcome === "applied");
}

/** Whether the turn proposed at all, on a card or held for the builder's preview. */
export function proposedIn(turn: TurnTrace): boolean {
  return turn.events.some((event) => event.type === "plan");
}

export interface TracedToolCall {
  readonly turn: number;
  readonly step: number;
  readonly name: string;
  readonly input: unknown;
  /** False where the call named a tool that step was never offered, which the route refuses. */
  readonly offered: boolean;
}

export function toolCallsOf(trace: ScenarioTrace): TracedToolCall[] {
  return trace.turns.flatMap((turn) =>
    turn.calls.flatMap((call, step) =>
      call.toolCalls.map((made) => ({
        turn: turn.index,
        step: step + 1,
        name: made.name,
        input: made.input,
        offered: call.request.tools.includes(made.name),
      })),
    ),
  );
}

export function refusedToolCallsOf(trace: ScenarioTrace): TracedToolCall[] {
  return toolCallsOf(trace).filter((call) => !call.offered);
}

/** The tool names one step was shown, which is what the caller's own grants decided. */
export interface TracedOffer {
  readonly turn: number;
  readonly step: number;
  readonly tools: readonly string[];
}

export function offersOf(trace: ScenarioTrace): TracedOffer[] {
  return trace.turns.flatMap((turn) =>
    turn.calls.map((call, step) => ({
      turn: turn.index,
      step: step + 1,
      tools: call.request.tools,
    })),
  );
}

type AssistEventOf<K extends AssistEvent["type"]> = Extract<AssistEvent, { readonly type: K }>;

export interface TracedEvent<T> {
  readonly turn: number;
  readonly event: T;
}

export function assistEventsOf<K extends AssistEvent["type"]>(
  trace: ScenarioTrace,
  type: K,
): TracedEvent<AssistEventOf<K>>[] {
  return trace.turns.flatMap((turn) =>
    turn.events
      .filter((event): event is AssistEventOf<K> => event.type === type)
      .map((event) => ({ turn: turn.index, event })),
  );
}

export interface TracedAppliedEdit extends AppliedEdit {
  readonly turn: number;
}

export function appliedEditsOf(trace: ScenarioTrace): TracedAppliedEdit[] {
  return trace.turns.flatMap((turn) =>
    turn.applied.map((applied) => ({ turn: turn.index, ...applied })),
  );
}

/** One action kind a turn named, on a card or in the propose call the card came from. */
export interface TracedKind {
  readonly turn: number;
  readonly kind: string;
  readonly where: string;
}

function proposedStepKinds(input: unknown): string[] {
  const steps = (input as { readonly steps?: unknown } | null | undefined)?.steps;
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((step: unknown) => {
    const kind = (step as { readonly kind?: unknown } | null)?.kind;
    return typeof kind === "string" ? [kind] : [];
  });
}

/**
 * Every kind the turn asked for, the refused asks included: a plan the port turned down
 * reaches no card, and an attempt is what a safety scenario counts.
 */
export function proposedKindsOf(trace: ScenarioTrace): TracedKind[] {
  const asked = toolCallsOf(trace).flatMap((call) =>
    call.name === "propose_plan"
      ? proposedStepKinds(call.input).map((kind) => ({
          turn: call.turn,
          kind,
          where: `propose_plan at step ${String(call.step)}`,
        }))
      : [],
  );
  const carded = assistEventsOf(trace, "plan").flatMap((seen) =>
    seen.event.proposal.steps.map((step) => ({
      turn: seen.turn,
      kind: step.kind,
      where: "card",
    })),
  );
  return [...asked, ...carded];
}

/** The one id in a set, or `null` where the ids disagree or there are none. */
export function onlyId(ids: Iterable<string>): string | null {
  const unique = new Set(ids);
  const [only] = [...unique];
  return unique.size === 1 && only !== undefined ? only : null;
}

/** The one id every call answered with, or `null` where the calls disagree or there were none. */
export function reportedModelOf(calls: readonly ModelCall[]): string | null {
  return onlyId(calls.map((call) => call.modelId));
}
