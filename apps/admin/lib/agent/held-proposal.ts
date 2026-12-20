import {
  isDraftGroup,
  type DraftForm,
  type DraftPin,
  type DraftStep,
  type DraftStepItem,
} from "../forms/types.ts";

/**
 * A builder turn's held proposal as the browser keeps it: library steps nobody has saved, where
 * each new question goes, and the hold token the API signed over both. The browser cannot add
 * to it: every request carrying it is checked against that token.
 */

export const HELD_KINDS = ["question.create", "question.saveDraft", "question.newVersion"] as const;

export type HeldKind = (typeof HELD_KINDS)[number];

/** A step the proposal makes for its new questions, created when the first of them is placed. */
export interface HeldNewStep {
  readonly stepId: string;
  readonly title: Readonly<Record<string, string>>;
  readonly position?: number;
}

export type HeldPlacement =
  | { readonly stepId: string; readonly position?: number }
  | { readonly newStep: HeldNewStep; readonly position?: number }
  | { readonly repin: true };

export interface HeldStep {
  readonly n: number;
  readonly kind: HeldKind;
  readonly args: Readonly<Record<string, unknown>>;
  readonly placement?: HeldPlacement;
}

export const HELD_CHANGES = ["optional", "required", "wording"] as const;

export type HeldChange = (typeof HELD_CHANGES)[number];

export interface HeldTarget {
  readonly n: number;
  readonly kind: HeldKind;
  readonly questionId: string;
  readonly version: number;
  /** What a draft rewrite changes, when the API could read it as one thing. */
  readonly change?: HeldChange;
}

/** What a request carries back: exactly the token's own steps, any of them discarded. */
export interface HeldProposalWire {
  readonly holdId: string;
  readonly token: string;
  readonly steps: readonly HeldStep[];
}

export interface HeldState {
  readonly formId: string;
  readonly proposal: HeldProposalWire;
  readonly targets: readonly HeldTarget[];
  /** Set once the API refused this hold, which leaves Discard as the only way on. */
  readonly refused?: string;
}

export function isHeldKind(kind: unknown): kind is HeldKind {
  return HELD_KINDS.some((candidate) => candidate === kind);
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function isIndex(raw: unknown): raw is number {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0;
}

function parseNewStep(raw: unknown): HeldNewStep | undefined {
  if (!isRecord(raw)) return undefined;
  const { stepId, title, position } = raw;
  if (typeof stepId !== "string" || stepId === "" || !isRecord(title)) return undefined;
  if (!Object.values(title).every((text) => typeof text === "string")) return undefined;
  if (position !== undefined && !isIndex(position)) return undefined;
  const words = title as Record<string, string>;
  return position === undefined ? { stepId, title: words } : { stepId, title: words, position };
}

function parsePlacement(raw: unknown): HeldPlacement | undefined {
  if (!isRecord(raw)) return undefined;
  if (raw["repin"] === true) return { repin: true };
  if (raw["newStep"] !== undefined) {
    const newStep = parseNewStep(raw["newStep"]);
    if (newStep === undefined) return undefined;
    const at = raw["position"];
    if (at !== undefined && !isIndex(at)) return undefined;
    return at === undefined ? { newStep } : { newStep, position: at };
  }
  const stepId = raw["stepId"];
  if (typeof stepId !== "string" || stepId === "") return undefined;
  const position = raw["position"];
  return isIndex(position) ? { stepId, position } : { stepId };
}

function parseStep(raw: unknown): HeldStep | undefined {
  if (!isRecord(raw)) return undefined;
  const { n, kind, args } = raw;
  if (!isIndex(n) || !isHeldKind(kind) || !isRecord(args)) return undefined;
  const placement = raw["placement"] === undefined ? undefined : parsePlacement(raw["placement"]);
  if (raw["placement"] !== undefined && placement === undefined) return undefined;
  return { n, kind, args, ...(placement === undefined ? {} : { placement }) };
}

function parseTarget(raw: unknown): HeldTarget | undefined {
  if (!isRecord(raw)) return undefined;
  const { n, kind, questionId, version } = raw;
  if (!isIndex(n) || !isHeldKind(kind) || typeof questionId !== "string") return undefined;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return undefined;
  const change = HELD_CHANGES.find((candidate) => candidate === raw["change"]);
  return change === undefined
    ? { n, kind, questionId, version }
    : { n, kind, questionId, version, change };
}

function parseList<T>(raw: unknown, parse: (entry: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: T[] = [];
  for (const entry of raw) {
    const parsed = parse(entry);
    if (parsed === undefined) return undefined;
    out.push(parsed);
  }
  return out;
}

/** A held proposal as a request relays it; the API checks it against its hold token. */
export function parseHeldWire(raw: unknown): HeldProposalWire | undefined {
  if (!isRecord(raw)) return undefined;
  const { holdId, token } = raw;
  if (typeof holdId !== "string" || typeof token !== "string" || token === "") return undefined;
  const steps = parseList(raw["steps"], parseStep);
  if (steps === undefined || steps.length === 0) return undefined;
  return { holdId, token, steps };
}

/** A held proposal as an event or tab storage holds it; one unreadable member drops it whole. */
export function parseHeld(formId: unknown, held: unknown, targets: unknown): HeldState | undefined {
  if (typeof formId !== "string" || formId === "") return undefined;
  const proposal = parseHeldWire(held);
  const parsedTargets = parseList(targets, parseTarget);
  if (proposal === undefined || parsedTargets === undefined) return undefined;
  return { formId, proposal, targets: parsedTargets };
}

export const HELD_STORAGE_PREFIX = "qcms-builder-held:";

/** Per account and form: a form belongs to one workspace, so the switcher has no part in it. */
export function heldStorageKey(user: string, formId: string): string {
  const parts = [user, formId].map((part) => encodeURIComponent(part));
  return `${HELD_STORAGE_PREFIX}${parts.join(":")}`;
}

export function serializeHeld(state: HeldState, user: string): string {
  return JSON.stringify({
    user,
    formId: state.formId,
    held: state.proposal,
    targets: state.targets,
    ...(state.refused === undefined ? {} : { refused: state.refused }),
  });
}

/** Tab storage is writable by whoever holds the tab; an entry for anyone else is dropped. */
export function parseStoredHeld(raw: string | null, user: string): HeldState | undefined {
  if (raw === null || user === "") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed) || parsed["user"] !== user) return undefined;
  const state = parseHeld(parsed["formId"], parsed["held"], parsed["targets"]);
  if (state === undefined) return undefined;
  const refused = parsed["refused"];
  return typeof refused === "string" ? { ...state, refused } : state;
}

/** One proposed question as the list and the save bar show it. */
export interface HeldRow {
  readonly n: number;
  readonly kind: HeldKind;
  readonly change?: HeldChange;
  readonly questionId: string;
  readonly version: number;
  readonly label: string;
  readonly type: string;
  /** The step it was placed on is no longer in the draft. */
  readonly stepGone: boolean;
}

function definitionOf(step: HeldStep): Record<string, unknown> | undefined {
  const definition = step.args["definition"];
  return isRecord(definition) ? definition : undefined;
}

function labelOf(definition: Record<string, unknown> | undefined, locale: string): string {
  const label = definition?.["label"];
  if (!isRecord(label)) return "";
  const own = label[locale];
  if (typeof own === "string") return own;
  const first = Object.values(label).find((value) => typeof value === "string");
  return typeof first === "string" ? first : "";
}

export function heldRows(state: HeldState, draft: DraftForm | null): readonly HeldRow[] {
  const locale = draft?.defaultLocale ?? "en";
  const stepIds = new Set((draft?.steps ?? []).map((step) => step.stepId));
  return state.proposal.steps.map((step) => {
    const target = state.targets.find((entry) => entry.n === step.n);
    const definition = definitionOf(step);
    const type = definition?.["type"];
    const placement = step.placement;
    return {
      n: step.n,
      kind: step.kind,
      ...(target?.change === undefined ? {} : { change: target.change }),
      questionId: target?.questionId ?? "",
      version: target?.version ?? 0,
      label: labelOf(definition, locale),
      type: typeof type === "string" ? type : "",
      stepGone:
        draft !== null &&
        placement !== undefined &&
        "stepId" in placement &&
        !stepIds.has(placement.stepId),
    };
  });
}

/** Save to library is off while any proposed question has lost its step, or the hold was refused. */
export function canSave(state: HeldState, draft: DraftForm | null): boolean {
  return state.refused === undefined && heldRows(state, draft).every((row) => !row.stepGone);
}

function pinsIn(items: readonly DraftStepItem[]): readonly DraftPin[] {
  return items.flatMap((item) => (isDraftGroup(item) ? item.items : [item]));
}

function onForm(draft: DraftForm, questionId: string): boolean {
  return draft.steps.some((step) =>
    pinsIn(step.items).some((pin) => pin.questionId === questionId),
  );
}

function repinned(items: readonly DraftStepItem[], target: HeldTarget): DraftStepItem[] {
  return items.map((item) => {
    if (isDraftGroup(item)) {
      return {
        ...item,
        items: item.items.map((pin) =>
          pin.questionId === target.questionId ? { ...pin, version: target.version } : pin,
        ),
      };
    }
    return item.questionId === target.questionId ? { ...item, version: target.version } : item;
  });
}

/**
 * The stored draft with the held placements applied, recomputed on every preview so a co-editor's
 * change or an Undo is followed. A position past the end is clamped; a step that is gone is skipped.
 */
export function overlayDraft(draft: DraftForm, state: HeldState): DraftForm {
  let steps: readonly DraftStep[] = draft.steps;
  for (const step of state.proposal.steps) {
    const placement = step.placement;
    const target = state.targets.find((entry) => entry.n === step.n);
    if (placement === undefined || target === undefined) continue;
    const current: DraftForm = { ...draft, steps };
    if ("repin" in placement) {
      steps = steps.map((entry) => ({ ...entry, items: repinned(entry.items, target) }));
      continue;
    }
    if (onForm(current, target.questionId)) continue;
    const pin = { questionId: target.questionId, version: target.version };
    const onto = "newStep" in placement ? placement.newStep.stepId : placement.stepId;
    if ("newStep" in placement && !steps.some((entry) => entry.stepId === onto)) {
      const made: DraftStep = { stepId: onto, title: placement.newStep.title, items: [pin] };
      const next = [...steps];
      next.splice(Math.min(placement.newStep.position ?? next.length, next.length), 0, made);
      steps = next;
      continue;
    }
    steps = steps.map((entry) => {
      if (entry.stepId !== onto) return entry;
      const items = [...entry.items];
      const at = Math.min(placement.position ?? items.length, items.length);
      items.splice(at, 0, pin);
      return { ...entry, items };
    });
  }
  return { ...draft, steps };
}

/** The question ids the preview marks Proposed: every one a held step writes. */
export function proposedIds(state: HeldState | undefined): ReadonlySet<string> {
  return new Set((state?.targets ?? []).map((target) => target.questionId));
}

export function discardStep(state: HeldState, n: number): HeldState | undefined {
  const steps = state.proposal.steps.filter((step) => step.n !== n);
  if (steps.length === 0) return undefined;
  return {
    ...state,
    proposal: { ...state.proposal, steps },
    targets: state.targets.filter((target) => target.n !== n),
  };
}

/** What is left held once a card ran: the steps that ran are in the library now. */
export function withoutRun(state: HeldState, ran: readonly number[]): HeldState | undefined {
  let next: HeldState | undefined = state;
  for (const n of ran) {
    if (next === undefined) return undefined;
    next = discardStep(next, n);
  }
  return next;
}
