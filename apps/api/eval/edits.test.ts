import { parseFormDefinition } from "@roonga/qcms-core";
import { describe, expect, it } from "vitest";

import { EditResultTurnBody } from "../src/features/agent/schema.js";
import { BUILDER_EDIT_OPS, type BuilderEditOp } from "../src/features/agent/tools/edit.js";
import type { AssistEvent } from "../src/features/agent/types.js";
import {
  applyTurnEdits,
  editResultTurn,
  undoEdits,
  type SaveOutcome,
  type UndoEntry,
} from "./edits.js";
import { EDIT_OUTCOMES, type AppliedEdit } from "./trace.js";

const FORM_ID = "frm_eval_edits";

const parsed = parseFormDefinition({
  formId: FORM_ID,
  defaultLocale: "en",
  title: { en: "Edits" },
  steps: [
    { stepId: "stp_one", title: { en: "One" }, items: [{ questionId: "q_one", version: 1 }] },
  ],
  rules: [],
});
if (!parsed.ok) throw new Error("the edits fixture definition did not parse");
const DEFINITION = parsed.value;

function editsEvent(ops: readonly BuilderEditOp[]): AssistEvent {
  return {
    type: "edits",
    formId: FORM_ID,
    turnId: "trn_eval_edits",
    edits: ops.map((op, at) => ({
      index: at + 1,
      op,
      token: `etk_${String(at + 1)}`,
      definition: DEFINITION,
    })),
  };
}

/** Answers each save in turn, and records the tokens it was handed. */
function saver(answers: readonly SaveOutcome[]): {
  save: (edit: { readonly token: string }) => Promise<SaveOutcome>;
  tokens: string[];
} {
  const tokens: string[] = [];
  return {
    tokens,
    save: (edit) => {
      tokens.push(edit.token);
      return Promise.resolve(answers[tokens.length - 1] ?? { status: 200, code: null });
    },
  };
}

describe("applying one turn's edits", () => {
  it("saves each edit under its own token, in order", async () => {
    const { save, tokens } = saver([]);

    const applied = await applyTurnEdits([editsEvent(["copy", "step", "rule"])], save);

    expect(tokens).toEqual(["etk_1", "etk_2", "etk_3"]);
    expect(applied).toEqual([
      { op: "copy", outcome: "applied", status: 200, code: null },
      { op: "step", outcome: "applied", status: 200, code: null },
      { op: "rule", outcome: "applied", status: 200, code: null },
    ]);
  });

  it("stops at the first refusal and leaves every later edit not run", async () => {
    const { save, tokens } = saver([
      { status: 200, code: null },
      { status: 409, code: "APPEARANCE_LOCKED" },
    ]);

    const applied = await applyTurnEdits([editsEvent(["copy", "appearance", "step"])], save);

    expect(tokens).toEqual(["etk_1", "etk_2"]);
    expect(applied).toEqual([
      { op: "copy", outcome: "applied", status: 200, code: null },
      { op: "appearance", outcome: "failed", status: 409, code: "APPEARANCE_LOCKED" },
      { op: "step", outcome: "not-run", status: null, code: null },
    ]);
  });

  it("sends nothing to save when the turn emitted no edit", async () => {
    const { save, tokens } = saver([]);

    expect(await applyTurnEdits([{ type: "status", phase: "thinking" }], save)).toEqual([]);
    expect(tokens).toEqual([]);
  });
});

describe("undoing a turn's edits", () => {
  const before = { definition: { v: 0 }, appearance: null };

  it("records each applied edit's Undo with the state before that edit", async () => {
    const ledger = { turn: 1, before, entries: [] as UndoEntry[] };
    const { save } = saver([
      { status: 200, code: null, issues: 0, undoToken: "utk_1" },
      { status: 200, code: null, issues: 2, undoToken: "utk_2" },
    ]);

    const applied = await applyTurnEdits([editsEvent(["copy", "step"])], save, ledger);

    expect(applied.map((edit) => edit.issues)).toEqual([0, 2]);
    expect(ledger.entries.map((entry) => [entry.index, entry.token])).toEqual([
      [0, "utk_1"],
      [1, "utk_2"],
    ]);
    expect(ledger.entries[0]?.pre).toEqual(before);
    expect(ledger.entries[1]?.pre).toEqual({ definition: DEFINITION, appearance: null });
  });

  it("records no Undo for a refused edit or one the save gave no token for", async () => {
    const ledger = { turn: 1, before, entries: [] as UndoEntry[] };
    const { save } = saver([
      { status: 200, code: null, undoToken: null },
      { status: 409, code: "AGENT_EDIT_REVISION" },
    ]);

    await applyTurnEdits([editsEvent(["copy", "step"])], save, ledger);

    expect(ledger.entries).toEqual([]);
  });

  it("undoes latest first, and stops at the first refusal", async () => {
    const entry = (index: number): UndoEntry => ({
      turn: 1,
      index,
      op: "copy",
      token: `utk_${String(index)}`,
      pre: before,
    });
    const tokens: string[] = [];
    const answers: SaveOutcome[] = [
      { status: 200, code: null },
      { status: 409, code: "AGENT_UNDO_SUPERSEDED" },
    ];

    const undone = await undoEdits([entry(0), entry(1), entry(2)], (_pre, token) => {
      tokens.push(token);
      return Promise.resolve(answers[tokens.length - 1] ?? { status: 200, code: null });
    });

    expect(tokens).toEqual(["utk_2", "utk_1"]);
    expect(undone.map((done) => [done.index, done.outcome])).toEqual([
      [2, "undone"],
      [1, "failed"],
      [0, "not-run"],
    ]);
  });
});

describe("what the next turn is told about those edits", () => {
  it("carries the ops and outcomes the route's own schema takes", () => {
    const applied: AppliedEdit[] = EDIT_OUTCOMES.map((outcome, at) => ({
      op: BUILDER_EDIT_OPS[at] ?? "copy",
      outcome,
      status: null,
      code: null,
    }));

    const turn = editResultTurn(applied);

    expect(EditResultTurnBody.parse(turn)).toEqual({
      role: "edit-result",
      edits: applied.map((edit) => ({ op: edit.op, outcome: edit.outcome })),
    });
  });

  it("says nothing at all where no edit was applied", () => {
    expect(editResultTurn([])).toBeUndefined();
  });
});
