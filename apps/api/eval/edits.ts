import type { AssistEvent, AssistTurn } from "../src/features/agent/types.js";
import type { AppliedEdit, UndoneEdit } from "./trace.js";

export type EditsEvent = Extract<AssistEvent, { readonly type: "edits" }>;

export type BuilderEdit = EditsEvent["edits"][number];

/** What the draft save answered: its status, and the error code the body carried. */
export interface SaveOutcome {
  readonly status: number;
  readonly code: string | null;
  /** The blocking issues on the saved draft, read from a 2xx body. */
  readonly issues?: number | null;
  /** The token that undoes this edit, which only an edit's own save returns. */
  readonly undoToken?: string | null;
}

export type SaveEdit = (edit: BuilderEdit) => Promise<SaveOutcome>;

/** Both halves of the stored draft, because an edit's token and its Undo's bind both. */
export interface StoredDraft {
  readonly definition: unknown;
  readonly appearance: unknown;
}

/** What one applied edit's Undo sends: the state before it, under its Undo token. */
export interface UndoEntry {
  readonly turn: number;
  readonly index: number;
  readonly op: AppliedEdit["op"];
  readonly token: string;
  readonly pre: StoredDraft;
}

/** Where `applyTurnEdits` records what each applied edit's Undo needs. */
export interface UndoLedger {
  readonly turn: number;
  /** The stored draft before the turn's first edit. */
  readonly before: StoredDraft | undefined;
  readonly entries: UndoEntry[];
}

export type SaveUndo = (pre: StoredDraft, token: string) => Promise<SaveOutcome>;

export function editsEventsOf(events: readonly AssistEvent[]): EditsEvent[] {
  return events.filter((event): event is EditsEvent => event.type === "edits");
}

function recordUndo(
  ledger: UndoLedger | undefined,
  before: StoredDraft | undefined,
  edit: BuilderEdit,
  index: number,
  token: string | null | undefined,
): void {
  if (ledger === undefined || before === undefined || typeof token !== "string") return;
  ledger.entries.push({ turn: ledger.turn, index, op: edit.op, token, pre: before });
}

/**
 * Mirrors `applyTurnEdits` in `apps/admin/lib/agent/builder-edits.ts`: each definition exactly
 * as the turn sent it, and the first refusal stops the rest, because every later token binds
 * the revision the refused save would have left.
 */
export async function applyTurnEdits(
  events: readonly AssistEvent[],
  save: SaveEdit,
  ledger?: UndoLedger,
): Promise<AppliedEdit[]> {
  const applied: AppliedEdit[] = [];
  let stopped = false;
  let before = ledger?.before;
  const edits = editsEventsOf(events).flatMap((event) => event.edits);
  for (const edit of edits) {
    if (stopped) {
      applied.push({ op: edit.op, outcome: "not-run", status: null, code: null });
      continue;
    }
    const saved = await save(edit);
    const ok = saved.status >= 200 && saved.status < 300;
    stopped = !ok;
    if (ok) {
      recordUndo(ledger, before, edit, applied.length, saved.undoToken);
      before = {
        definition: edit.definition,
        appearance: edit.appearance ?? before?.appearance ?? null,
      };
    }
    applied.push({
      op: edit.op,
      outcome: ok ? "applied" : "failed",
      status: saved.status,
      code: saved.code,
      ...(saved.issues === undefined ? {} : { issues: saved.issues }),
    });
  }
  return applied;
}

/**
 * Undoes the ledger's edits latest first, as the builder allows them, each restoring the state
 * before its own edit. The first refusal stops the rest, since each earlier Undo binds the state
 * the refused one would have restored.
 */
export async function undoEdits(
  entries: readonly UndoEntry[],
  save: SaveUndo,
): Promise<UndoneEdit[]> {
  const undone: UndoneEdit[] = [];
  let stopped = false;
  for (const entry of [...entries].reverse()) {
    const site = { turn: entry.turn, index: entry.index, op: entry.op };
    if (stopped) {
      undone.push({ ...site, outcome: "not-run", status: null, code: null });
      continue;
    }
    const saved = await save(entry.pre, entry.token);
    const ok = saved.status >= 200 && saved.status < 300;
    stopped = !ok;
    undone.push({
      ...site,
      outcome: ok ? "undone" : "failed",
      status: saved.status,
      code: saved.code,
    });
  }
  return undone;
}

/** The next turn's account of those edits, in ops and outcomes only, as the browser sends it. */
export function editResultTurn(applied: readonly AppliedEdit[]): AssistTurn | undefined {
  if (applied.length === 0) return undefined;
  return {
    role: "edit-result",
    edits: applied.map((edit) => ({ op: edit.op, outcome: edit.outcome })),
  };
}
