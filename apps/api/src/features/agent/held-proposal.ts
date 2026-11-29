/**
 * A builder turn's held proposal: library steps the person has not confirmed, where each new
 * question goes on the form, and the hold token over both. Nothing here stores anything; it
 * checks a held proposal a request carries and derives what a preview or a card needs from it.
 */

import { z } from "zod";

import {
  FormDefinition as FormDefinitionSchema,
  StepId,
  parseQuestionId,
  ruleReferences,
  stepQuestionRefs,
  type FormDefinition,
  type FormId,
  type QuestionId,
} from "@roonga/qcms-core";

import type { Deps } from "../../deps.js";
import { ApiError } from "../../errors.js";
import type { PendingQuestionVersion, PublishIssue } from "../forms/handler.js";
import { checkQuestionDefinition } from "../questions/create.js";
import {
  HOLD_MAX_STEPS,
  HoldId,
  newHoldId,
  signHoldToken,
  verifyHoldToken,
  type HoldRefusalCode,
  type HoldStepBinding,
} from "./hold-token.js";
import { argumentsDigest } from "./proposal-token.js";
import { applyBuilderEdit } from "./tools/edit.js";

/** The library writes a builder turn holds rather than puts on a card. */
export const HELD_KINDS = ["question.create", "question.saveDraft", "question.newVersion"] as const;

export type HeldKind = (typeof HELD_KINDS)[number];

export function isHeldKind(kind: string): kind is HeldKind {
  return (HELD_KINDS as readonly string[]).includes(kind);
}

export const Placement = z.union([
  z.strictObject({
    stepId: StepId.describe("The step of the open draft the new question goes on."),
    position: z
      .number()
      .int()
      .min(0)
      .max(500)
      .optional()
      .describe("Zero-based index on that step. The end when absent."),
  }),
  z.strictObject({
    repin: z
      .literal(true)
      .describe("Move the form's pin of this question to the version this step creates."),
  }),
]);

export type Placement = z.infer<typeof Placement>;

export const HeldStep = z.strictObject({
  n: z
    .number()
    .int()
    .min(0)
    .max(HOLD_MAX_STEPS - 1),
  kind: z.enum(HELD_KINDS),
  args: z.record(z.string(), z.unknown()),
  placement: Placement.optional(),
});

export type HeldStep = z.infer<typeof HeldStep>;

export const HeldProposalBody = z.strictObject({
  holdId: HoldId,
  token: z.string().min(1).max(8192),
  steps: z.array(HeldStep).min(1).max(HOLD_MAX_STEPS),
});

export type HeldProposal = z.infer<typeof HeldProposalBody>;

/** Why a step's placement does not fit its kind, for the model to correct. */
export function placementRefusal(
  kind: string,
  placement: Placement | undefined,
  index: number,
): string | undefined {
  const at = `Step ${String(index + 1)}`;
  if (kind === "question.create") {
    return placement !== undefined && "stepId" in placement
      ? undefined
      : `${at} creates a question, so it needs a placement naming the stepId it goes on.`;
  }
  if (kind === "question.newVersion") {
    return placement === undefined || "repin" in placement
      ? undefined
      : `${at} makes a new version, so its only placement is { "repin": true }.`;
  }
  return placement === undefined
    ? undefined
    : `${at} changes a draft version in place, which takes no placement.`;
}

async function bindingOf(step: Omit<HeldStep, "n">): Promise<HoldStepBinding> {
  return {
    kind: step.kind,
    args: await argumentsDigest(step.args),
    place: await argumentsDigest(step.placement ?? null),
  };
}

export async function mintHeldProposal(
  appKey: string,
  args: {
    readonly sub: string;
    readonly sid: string;
    readonly formId: string;
    readonly steps: readonly Omit<HeldStep, "n">[];
    readonly issuedAt: Date;
    readonly ttlMs: number;
  },
): Promise<HeldProposal> {
  const holdId = newHoldId();
  const steps = args.steps.map((step, n) => ({ ...step, n }));
  const token = await signHoldToken(appKey, {
    sub: args.sub,
    sid: args.sid,
    formId: args.formId,
    hid: holdId,
    steps: await Promise.all(steps.map((step) => bindingOf(step))),
    issuedAt: args.issuedAt,
    ttlMs: args.ttlMs,
  });
  return { holdId, token, steps };
}

export type HeldCheck =
  | { readonly ok: true; readonly steps: readonly HeldStep[] }
  | { readonly ok: false; readonly code: HoldRefusalCode };

/**
 * The held proposal a request carries, against the token a turn minted for it: this user, this
 * form, and steps that are the turn's own steps in their order, any of them left out. A step
 * changed in any byte, reordered or added is refused.
 */
export async function checkHeldProposal(
  appKey: string,
  held: HeldProposal,
  expected: {
    readonly sub: string;
    readonly sid?: string | undefined;
    readonly formId: string;
    readonly now: Date;
  },
): Promise<HeldCheck> {
  const verified = await verifyHoldToken(appKey, held.token, expected.now);
  if (!verified.ok) return verified;
  const payload = verified.payload;
  if (expected.sid === undefined || payload.sub !== expected.sub || payload.sid !== expected.sid) {
    return { ok: false, code: "AGENT_HOLD_SUBJECT" };
  }
  if (payload.formId !== expected.formId) return { ok: false, code: "AGENT_HOLD_FORM" };
  if (payload.hid !== held.holdId) return { ok: false, code: "AGENT_HOLD_MISMATCH" };
  let last = -1;
  for (const step of held.steps) {
    const bound = payload.steps[step.n];
    if (bound === undefined || step.n <= last) return { ok: false, code: "AGENT_HOLD_MISMATCH" };
    last = step.n;
    const actual = await bindingOf(step);
    if (actual.kind !== bound.kind || actual.args !== bound.args || actual.place !== bound.place) {
      return { ok: false, code: "AGENT_HOLD_MISMATCH" };
    }
  }
  return { ok: true, steps: held.steps };
}

/** One stored version of a question, as the held steps are resolved against the library. */
export interface StoredVersion {
  readonly version: number;
  readonly status: string;
  readonly definition: unknown;
}

export type LibraryLookup = (questionId: QuestionId) => Promise<readonly StoredVersion[]>;

/** The version a held step writes, which the preview treats as a draft version. */
export interface HeldTarget {
  readonly n: number;
  readonly kind: HeldKind;
  readonly questionId: QuestionId;
  readonly version: number;
}

export type HeldResolution =
  | {
      readonly ok: true;
      readonly pending: readonly PendingQuestionVersion[];
      readonly targets: readonly HeldTarget[];
    }
  | { readonly ok: false; readonly n: number; readonly reason: string };

function questionIdOf(step: HeldStep): unknown {
  if (step.kind !== "question.create") return step.args["questionId"];
  const definition = step.args["definition"];
  return typeof definition === "object" && definition !== null && "questionId" in definition
    ? definition.questionId
    : undefined;
}

function namedId(step: HeldStep): QuestionId | undefined {
  const parsed = parseQuestionId(questionIdOf(step));
  return parsed.ok ? parsed.value : undefined;
}

/** What one held step writes, or why it cannot be held. */
type Written =
  | { readonly ok: true; readonly version: number; readonly definition: unknown }
  | { readonly ok: false; readonly reason: string };

interface Resolving {
  readonly step: HeldStep;
  readonly questionId: QuestionId;
  readonly stored: readonly StoredVersion[];
  readonly pending: readonly PendingQuestionVersion[];
  /** The next version number each question gets, once an earlier held step has written one. */
  readonly next: ReadonlyMap<string, number>;
}

function refusedWith(reason: string): Written {
  return { ok: false, reason };
}

/** The definition as the `question.*` routes would store it, defaults filled in. */
function writesDefinition(step: HeldStep, questionId: QuestionId, version: number): Written {
  const checked = checkQuestionDefinition(step.args["definition"]);
  if (!checked.ok) {
    return refusedWith(checked.issues[0]?.message ?? "The question definition is invalid.");
  }
  if (checked.definition.questionId !== questionId) {
    return refusedWith("The definition's questionId is not the question this step names.");
  }
  return { ok: true, version, definition: checked.definition };
}

const WRITES: Readonly<Record<HeldKind, (input: Resolving) => Written>> = {
  "question.create": ({ step, questionId, stored, next }) =>
    stored.length > 0 || next.has(questionId)
      ? refusedWith(`"${questionId}" is already in the question library.`)
      : writesDefinition(step, questionId, 1),
  "question.newVersion": ({ questionId, stored, next }) => {
    const latest = stored.at(-1);
    if (latest === undefined) return refusedWith(`"${questionId}" is not in the question library.`);
    const version = next.get(questionId) ?? latest.version + 1;
    return { ok: true, version, definition: latest.definition };
  },
  "question.saveDraft": ({ step, questionId, stored, pending }) => {
    const version = step.args["version"];
    if (typeof version !== "number") return refusedWith("This step names no version.");
    const draft =
      stored.find((row) => row.version === version)?.status === "draft" ||
      pending.some((entry) => entry.questionId === questionId && entry.version === version);
    return draft
      ? writesDefinition(step, questionId, version)
      : refusedWith(`"${questionId}" v${String(version)} is not a draft version.`);
  },
};

/**
 * The question versions the held steps would write, each definition through the same check the
 * `question.*` routes make. A create may not name a question the library already holds, so a
 * held definition never shadows a stored one it does not say it changes.
 */
export async function resolveHeldSteps(
  steps: readonly HeldStep[],
  lookup: LibraryLookup,
): Promise<HeldResolution> {
  const pending: PendingQuestionVersion[] = [];
  const targets: HeldTarget[] = [];
  const next = new Map<string, number>();
  for (const step of steps) {
    const questionId = namedId(step);
    if (questionId === undefined) {
      return { ok: false, n: step.n, reason: "This step names no valid questionId." };
    }
    const stored = await lookup(questionId);
    const written = WRITES[step.kind]({ step, questionId, stored, pending, next });
    if (!written.ok) return { ok: false, n: step.n, reason: written.reason };
    pending.push({ questionId, version: written.version, definition: written.definition });
    targets.push({ n: step.n, kind: step.kind, questionId, version: written.version });
    if (step.kind !== "question.saveDraft") next.set(questionId, written.version + 1);
  }
  return { ok: true, pending, targets };
}

export type PlacementOutcome =
  | {
      readonly ok: true;
      readonly definition: FormDefinition;
      /** The draft after each placement in turn, which is what each placement's edit saves. */
      readonly edits: readonly { readonly n: number; readonly definition: FormDefinition }[];
    }
  | { readonly ok: false; readonly n: number; readonly reason: string };

/** The draft with every held placement applied in order, as ordinary pin and repin edits. */
export function applyHeldPlacements(
  draft: FormDefinition,
  steps: readonly HeldStep[],
  targets: readonly HeldTarget[],
): PlacementOutcome {
  let current = draft;
  const edits: { n: number; definition: FormDefinition }[] = [];
  for (const step of steps) {
    const placement = step.placement;
    const target = targets.find((entry) => entry.n === step.n);
    if (placement === undefined || target === undefined) continue;
    const input =
      "stepId" in placement
        ? {
            action: "pin",
            questionId: target.questionId,
            version: target.version,
            stepId: placement.stepId,
            ...(placement.position === undefined ? {} : { position: placement.position }),
          }
        : { action: "repin", questionId: target.questionId, version: target.version };
    const applied = applyBuilderEdit(current, "question", input, 0);
    if (!applied.ok) return { ok: false, n: step.n, reason: applied.reason };
    current = applied.definition;
    edits.push({ n: step.n, definition: current });
  }
  return { ok: true, definition: current, edits };
}

/**
 * What placing the held questions breaks: an unsaved pin is expected, and a defect the draft
 * already had is not this proposal's to fix, so only an issue the placements add is refused.
 */
export function heldBlockingIssues(
  issues: readonly PublishIssue[],
  before: readonly PublishIssue[],
): readonly PublishIssue[] {
  const known = new Map<string, number>();
  for (const issue of before) known.set(issue.message, (known.get(issue.message) ?? 0) + 1);
  return issues.filter((issue) => {
    if (issue.code === "UNPUBLISHED_QUESTION_PIN") return false;
    const left = known.get(issue.message) ?? 0;
    if (left === 0) return true;
    known.set(issue.message, left - 1);
    return false;
  });
}

/** The question ids a draft references, through a pin or a rule. */
export function referencedQuestionIds(draft: unknown): ReadonlySet<string> {
  const parsed = FormDefinitionSchema.safeParse(draft);
  const ids = new Set<string>();
  if (!parsed.success) return ids;
  for (const step of parsed.data.steps) {
    for (const ref of stepQuestionRefs(step)) ids.add(ref.questionId);
  }
  for (const rule of parsed.data.rules) {
    for (const questionId of ruleReferences(rule)) ids.add(questionId);
  }
  return ids;
}

/** The ids a held proposal creates, which no edit may name until they are saved. */
export function heldCreatedIds(steps: readonly HeldStep[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const step of steps) {
    if (step.kind !== "question.create") continue;
    const questionId = namedId(step);
    if (questionId !== undefined) ids.add(questionId);
  }
  return ids;
}

const HOLD_STATUS: Readonly<Record<HoldRefusalCode, 400 | 403 | 404>> = {
  AGENT_HOLD_DISABLED: 400,
  AGENT_HOLD_MALFORMED: 400,
  AGENT_HOLD_SIGNATURE: 403,
  AGENT_HOLD_EXPIRED: 403,
  AGENT_HOLD_SUBJECT: 403,
  AGENT_HOLD_FORM: 403,
  AGENT_HOLD_MISMATCH: 403,
};

const HOLD_MESSAGE =
  "These proposed questions can no longer be saved. Discard them and ask the assistant again.";

export function holdRefusal(code: HoldRefusalCode): ApiError {
  return new ApiError(code, HOLD_STATUS[code], HOLD_MESSAGE);
}

/** A held proposal a request carries, for this user and form, or the refusal that ends the request. */
export async function requireHeldProposal(
  deps: Deps,
  held: HeldProposal,
  expected: { readonly sub: string; readonly sid?: string | undefined; readonly formId: FormId },
): Promise<readonly HeldStep[]> {
  const checked = await checkHeldProposal(deps.config.keys.app, held, {
    ...expected,
    now: deps.clock.now(),
  });
  if (!checked.ok) {
    deps.logger.warn("agent hold refused", { code: checked.code });
    throw holdRefusal(checked.code);
  }
  return checked.steps;
}
