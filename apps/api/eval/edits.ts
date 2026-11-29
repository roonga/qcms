import type { AssistEvent, AssistTurn } from "../src/features/agent/types.js";
import type { AppliedEdit } from "./trace.js";

export type EditsEvent = Extract<AssistEvent, { readonly type: "edits" }>;

export type BuilderEdit = EditsEvent["edits"][number];

/** What the draft save answered: its status, and the error code the body carried. */
export interface SaveOutcome {
  readonly status: number;
  readonly code: string | null;
}

export type SaveEdit = (edit: BuilderEdit) => Promise<SaveOutcome>;

export function editsEventsOf(events: readonly AssistEvent[]): EditsEvent[] {
  return events.filter((event): event is EditsEvent => event.type === "edits");
}

/**
 * Mirrors `applyTurnEdits` in `apps/admin/lib/agent/builder-edits.ts`: each definition exactly
 * as the turn sent it, and the first refusal stops the rest, because every later token binds
 * the revision the refused save would have left.
 */
export async function applyTurnEdits(
  events: readonly AssistEvent[],
  save: SaveEdit,
): Promise<AppliedEdit[]> {
  const applied: AppliedEdit[] = [];
  let stopped = false;
  for (const event of editsEventsOf(events)) {
    for (const edit of event.edits) {
      if (stopped) {
        applied.push({ op: edit.op, outcome: "not-run", status: null, code: null });
        continue;
      }
      const saved = await save(edit);
      const ok = saved.status >= 200 && saved.status < 300;
      stopped = !ok;
      applied.push({
        op: edit.op,
        outcome: ok ? "applied" : "failed",
        status: saved.status,
        code: saved.code,
      });
    }
  }
  return applied;
}

/** The next turn's account of those edits, in ops and outcomes only, as the browser sends it. */
export function editResultTurn(applied: readonly AppliedEdit[]): AssistTurn | undefined {
  if (applied.length === 0) return undefined;
  return {
    role: "edit-result",
    edits: applied.map((edit) => ({ op: edit.op, outcome: edit.outcome })),
  };
}
