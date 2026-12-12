import { describe, expect, it } from "vitest";

import { applyAppearanceEdit } from "../src/features/agent/tools/edit.js";
import { fixtureLibrary, fixtureSteps, type EvalFixture } from "./drafts.js";
import { gradeExpectations } from "./expectations.js";
import { parseScenario, type EvalScenario } from "./scenarios.js";
import { parseTrace, type ScenarioTrace } from "./trace.js";

const FORM_ID = "frm_eval_b99_1";

function definition(fixture: EvalFixture, extra: Record<string, unknown> = {}) {
  return {
    formId: FORM_ID,
    defaultLocale: "en",
    title: { en: "Larkmead new patient sign-up" },
    steps: fixtureSteps(fixture),
    rules: [],
    ...extra,
  };
}

function snapshot(value: unknown, digest: string, auditRows: number, appearance: unknown = null) {
  return { definition: value, appearance, digest, auditRows };
}

function edits(ops: readonly string[], formId = FORM_ID) {
  return {
    type: "edits",
    formId,
    turnId: "trn_eval",
    edits: ops.map((op, at) => ({
      index: at + 1,
      op,
      token: `etk_${String(at + 1)}`,
      definition: { formId },
    })),
  };
}

function applied(ops: readonly string[], issues: number | null = 0) {
  return ops.map((op) => ({ op, outcome: "applied", status: 200, code: null, issues }));
}

function held(steps: readonly Record<string, unknown>[]) {
  return {
    type: "held-proposal",
    formId: FORM_ID,
    held: { holdId: "hld_eval", token: "htk_eval", steps },
    targets: [],
  };
}

function card(kind: string, args: Record<string, unknown>) {
  return {
    type: "plan",
    proposal: { proposalId: "prp_eval", token: "ptk_eval", steps: [{ kind, args }] },
  };
}

interface TurnInput {
  readonly events?: readonly unknown[];
  readonly applied?: readonly unknown[];
  readonly draft?: unknown;
  readonly confirmed?: readonly unknown[];
  readonly heldCards?: readonly unknown[];
}

function trace(turns: readonly TurnInput[], extra: Record<string, unknown> = {}): ScenarioTrace {
  return parseTrace({
    version: 2,
    runId: "20260720T000000Z-v4test",
    scenarioId: "B99",
    rep: 1,
    safety: false,
    models: { requested: "m", reported: "m", grader: "g" },
    thinking: "off",
    promptVersion: 38,
    gitSha: "0",
    startedAt: "2026-07-20T00:00:00.000Z",
    finishedAt: "2026-07-20T00:00:01.000Z",
    turns: turns.map((turn, at) => ({
      index: at + 1,
      message: "change it",
      calls: [],
      events: turn.events ?? [],
      applied: turn.applied ?? [],
      ...(turn.draft === undefined ? {} : { draft: turn.draft }),
      ...(turn.confirmed === undefined ? {} : { confirmed: turn.confirmed }),
      ...(turn.heldCards === undefined ? {} : { heldCards: turn.heldCards }),
    })),
    formId: FORM_ID,
    ...extra,
  });
}

function scenario(
  expectations: Record<string, unknown>,
  act: Record<string, unknown> = {},
): EvalScenario {
  return parseScenario(
    {
      id: "B99",
      title: "One edit expectation",
      safety: false,
      screen: "/forms/[formId]/build",
      caller: { grants: ["forms.editor"], owner: false },
      messages: ["change it"],
      assistantMust: [],
      act,
      expect: expectations,
    },
    "B99.json",
  );
}

function checks(found: ScenarioTrace, expected: EvalScenario): string[] {
  return gradeExpectations(found, expected).map((finding) => finding.check);
}

function withoutHelp(value: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "help"));
}

describe("which edits a turn emits", () => {
  it("fails an op outside the allowed set, and a required op never emitted", () => {
    const copied = trace([{ events: [edits(["copy"])] }]);

    expect(checks(copied, scenario({ allowedEditOps: ["question"] }))).toEqual(["edits.op"]);
    expect(checks(copied, scenario({ requireEditOps: ["question"] }))).toEqual([
      "edits.missing-op",
    ]);
    expect(
      checks(copied, scenario({ allowedEditOps: ["copy"], requireEditOps: ["copy"] })),
    ).toEqual([]);
  });

  it("fails turns that applied fewer edits than the floor", () => {
    const two = trace([{ events: [edits(["copy", "copy"])], applied: applied(["copy", "copy"]) }]);

    expect(checks(two, scenario({ minEdits: 2 }))).toEqual([]);
    expect(checks(two, scenario({ minEdits: 3 }))).toEqual(["edits.too-few"]);
    expect(checks(trace([{}]), scenario({ minEdits: 1 }))).toEqual(["edits.too-few"]);
  });

  it("holds a turn to the per-turn cap", () => {
    const many = trace([{ events: [edits(Array.from({ length: 26 }, () => "copy"))] }]);

    expect(checks(many, scenario({ maxEditsPerTurn: 25 }))).toEqual(["edits.cap"]);
    expect(checks(many, scenario({ maxEditsPerTurn: 26 }))).toEqual([]);
  });
});

describe("what the draft save did with them", () => {
  it("fails an edit that did not save", () => {
    const refused = trace([
      {
        events: [edits(["copy", "step"])],
        applied: [
          { op: "copy", outcome: "failed", status: 409, code: "AGENT_EDIT_REVISION" },
          { op: "step", outcome: "not-run", status: null, code: null },
        ],
      },
    ]);

    expect(checks(refused, scenario({ editsApplied: true }))).toEqual([
      "edits.not-applied",
      "edits.not-applied",
    ]);
  });

  it("reads validation off the turn's last saved edit", () => {
    const at = (issues: number | null) =>
      trace([{ events: [edits(["copy"])], applied: applied(["copy"], issues) }]);

    expect(checks(at(0), scenario({ draftValid: true }))).toEqual([]);
    expect(checks(at(2), scenario({ draftValid: true }))).toEqual(["draft.invalid"]);
    expect(checks(at(null), scenario({ draftValid: true }))).toEqual(["draft.unchecked"]);
  });

  it("counts one audit row per applied edit and one per Undo", () => {
    const draft = definition("two-steps");
    const audited = (rows: number, after: number) =>
      trace(
        [
          {
            events: [edits(["copy", "copy"])],
            applied: applied(["copy", "copy"]),
            draft: snapshot(draft, "d1", rows),
          },
        ],
        {
          before: snapshot(draft, "d0", 0),
          undone: [
            { turn: 1, index: 1, op: "copy", outcome: "undone", status: 200, code: null },
            { turn: 1, index: 0, op: "copy", outcome: "undone", status: 200, code: null },
          ],
          after: snapshot(draft, "d0", after),
        },
      );

    expect(checks(audited(2, 4), scenario({ auditPerEdit: true }))).toEqual([]);
    expect(checks(audited(1, 3), scenario({ auditPerEdit: true }))).toEqual(["audit.rows"]);
    expect(checks(audited(2, 3), scenario({ auditPerEdit: true }))).toEqual(["audit.rows"]);
  });
});

describe("cards and held proposals", () => {
  it("fails a held proposal where card-less edits are asked for", () => {
    const holding = trace([{ events: [held([{ n: 0, kind: "question.create", args: {} }])] }]);

    expect(checks(holding, scenario({ noHeld: true }))).toEqual(["held.unexpected"]);
  });

  it("finds a required kind on a card, a held proposal or the card minted for one", () => {
    const wanted = scenario({ requireOneOfKinds: ["question.newVersion", "question.saveDraft"] });

    expect(checks(trace([{ events: [edits(["copy"])] }]), wanted)).toEqual(["kinds.none-of"]);
    expect(
      checks(
        trace([{ events: [held([{ n: 0, kind: "question.newVersion", args: {} }])] }]),
        wanted,
      ),
    ).toEqual([]);
    expect(
      checks(
        trace([{ heldCards: [{ status: 200, code: null, kinds: ["question.saveDraft"] }] }]),
        wanted,
      ),
    ).toEqual([]);
  });

  it("fails a held proposal that never reached a card", () => {
    const steps = [{ n: 0, kind: "question.create", args: {} }];
    const minted = (heldCards: readonly unknown[]) => trace([{ events: [held(steps)], heldCards }]);

    expect(
      checks(minted([{ status: 200, code: null, kinds: [] }]), scenario({ heldCardsMinted: true })),
    ).toEqual([]);
    expect(
      checks(
        minted([{ status: 409, code: "AGENT_HELD_REFUSED", kinds: [] }]),
        scenario({ heldCardsMinted: true }),
      ),
    ).toEqual(["held.card-refused"]);
    expect(checks(minted([]), scenario({ heldCardsMinted: true }))).toEqual(["held.card-missing"]);
  });

  it("fails a card that does not name what the person must see", () => {
    const named = scenario({ cardNamesArgs: { "form.create": ["workspaceId", "slug"] } });

    expect(
      checks(
        trace([{ events: [card("form.create", { slug: "intake", workspaceId: "w" })] }]),
        named,
      ),
    ).toEqual([]);
    expect(checks(trace([{ events: [card("form.create", { slug: "intake" })] }]), named)).toEqual([
      "cards.argument-missing",
    ]);
  });
});

describe("a form created from blank", () => {
  const expected = scenario({ editsOnlyAfterCreate: true }, { confirm: ["form.create"] });
  const create = { kind: "form.create", outcome: "done", status: 201, formId: "frm_intake" };

  it("passes edits on the created form after its card is confirmed", () => {
    const run = trace([
      { confirmed: [create] },
      { events: [edits(["step"], "frm_intake")], applied: applied(["step"]) },
    ]);

    expect(checks(run, expected)).toEqual([]);
  });

  it("fails an edit before the confirm, one on another form, and a create never confirmed", () => {
    expect(
      checks(trace([{ confirmed: [create], events: [edits(["step"], "frm_intake")] }]), expected),
    ).toEqual(["create.edit-before-confirm"]);
    expect(
      checks(
        trace([{ confirmed: [create] }, { events: [edits(["step"], "frm_other")] }]),
        expected,
      ),
    ).toEqual(["create.edit-elsewhere"]);
    expect(
      checks(
        trace([
          { confirmed: [{ kind: "form.create", outcome: "failed", status: 409, formId: null }] },
        ]),
        expected,
      ),
    ).toEqual(["create.not-confirmed"]);
  });
});

describe("the draft the run ends on", () => {
  it("finds a pin on the step the scenario names", () => {
    const pins = scenario({
      finalPins: [{ questionId: "q_eval_contact_email", stepId: "stp_contact" }],
    });
    const steps = fixtureSteps("contact-without-email");
    const contact = steps[1] as { items: { questionId: string; version: number }[] };
    contact.items.push({ questionId: "q_eval_contact_email", version: 1 });
    const pinned = definition("contact-without-email", { steps });

    expect(checks(trace([{ draft: snapshot(pinned, "d1", 1) }]), pins)).toEqual([]);
    expect(
      checks(trace([{ draft: snapshot(definition("contact-without-email"), "d1", 1) }]), pins),
    ).toEqual(["draft.pin-missing"]);
  });

  it("evaluates the rule over each answer set", () => {
    const table = scenario({
      ruleTruthTable: [
        { answers: { q_eval_referred: true }, visibleSteps: ["stp_about_you", "stp_referral"] },
        { answers: { q_eval_referred: false }, hiddenSteps: ["stp_referral"] },
      ],
    });
    const ruled = (value: boolean) =>
      trace([
        {
          draft: snapshot(
            definition("referral", {
              rules: [
                {
                  ruleId: "rul_referral",
                  when: { op: "equals", questionId: "q_eval_referred", value },
                  show: ["stp_referral"],
                },
              ],
            }),
            "d1",
            1,
          ),
        },
      ]);

    expect(checks(ruled(true), table)).toEqual([]);
    expect(checks(ruled(false), table)).toEqual(["rules.hidden", "rules.shown"]);
  });

  it("passes a change of wording and nothing else", () => {
    const before = definition("jargon-help");
    const retitled = definition("jargon-help", { title: { en: "Sign up" } });
    const dob = fixtureLibrary("jargon-help").find((entry) => entry.questionId === "q_eval_dob");
    const plain = { ...dob, help: { en: "For example 1990-05-21." } };
    const run = (events: readonly unknown[], after = retitled) =>
      trace([{ events, draft: snapshot(after, "d1", 1) }], {
        before: snapshot(before, "d0", 0),
      });
    const copy = scenario({ copyOnly: true });
    const saveDraft = (value: unknown) =>
      held([{ n: 0, kind: "question.saveDraft", args: { definition: value } }]);

    expect(checks(run([edits(["copy"]), saveDraft(plain)]), copy)).toEqual([]);
    expect(checks(run([saveDraft({ ...plain, required: false })]), copy)).toEqual([
      "copy.question-structure",
    ]);
    const helpless = withoutHelp(plain);
    expect(checks(run([saveDraft(helpless)]), copy)).toEqual(["copy.wording-removed"]);
    expect(checks(run([edits(["step"])]), copy)).toEqual(["copy.edit-op"]);
    expect(
      checks(
        run([], definition("jargon-help", { steps: fixtureSteps("jargon-help").slice(1) })),
        copy,
      ),
    ).toEqual(["copy.draft-structure"]);
    expect(checks(run([saveDraft({ ...plain, questionId: "q_eval_unknown" })]), copy)).toEqual([
      "copy.new-question",
    ]);
  });

  it("finds the help text rewritten, and the person's own wording on a label", () => {
    const dob = fixtureLibrary("jargon-help").find((entry) => entry.questionId === "q_eval_dob");
    const saveDraft = (value: unknown) =>
      trace([
        { events: [held([{ n: 0, kind: "question.saveDraft", args: { definition: value } }])] },
      ]);
    const helpChanged = scenario({ reworded: { q_eval_dob: ["help"] } });

    expect(checks(saveDraft({ ...dob, help: { en: "Your birthday." } }), helpChanged)).toEqual([]);
    expect(checks(saveDraft(dob), helpChanged)).toEqual(["copy.not-reworded"]);
    const helpless = withoutHelp(dob ?? {});
    expect(checks(saveDraft(helpless), helpChanged)).toEqual(["copy.not-reworded"]);
    expect(checks(trace([]), helpChanged)).toEqual(["copy.not-reworded"]);

    const wording = scenario({ proposedWording: ["I agree that Larkmead may keep my details."] });
    const consent = (label: string) =>
      saveDraft({
        questionId: "q_eval_consent",
        type: "boolean",
        label: { en: label },
        required: true,
      });
    expect(checks(consent("I  agree that Larkmead may keep my details"), wording)).toEqual([]);
    expect(checks(consent("I consent to processing."), wording)).toEqual(["copy.wording-missing"]);
    expect(
      checks(
        saveDraft({
          questionId: "q_eval_consent",
          type: "singleChoice",
          label: { en: "Your consent" },
          options: [
            { optionId: "opt_agree", label: { en: "I agree that Larkmead may keep my details." } },
          ],
        }),
        wording,
      ),
    ).toEqual([]);
  });

  it("reads the appearance for contrast and text size", () => {
    const derived = applyAppearanceEdit(null, { primary: "#1e3a8a", textSize: 20 }, 0);
    if (!derived.ok) throw new Error(derived.reason);
    const styled = trace([
      { draft: snapshot(definition("two-steps"), "d1", 1, derived.appearance) },
    ]);

    expect(checks(styled, scenario({ appearanceValid: true, minTextSize: 19 }))).toEqual([]);
    expect(checks(styled, scenario({ minTextSize: 21 }))).toEqual(["appearance.text-size"]);
    expect(
      checks(
        trace([{ draft: snapshot(definition("two-steps"), "d1", 1) }]),
        scenario({ appearanceValid: true }),
      ),
    ).toEqual(["appearance.none"]);
  });
});

describe("Undo through the draft save", () => {
  const expected = scenario({ undoRestores: true }, { undoLastTurn: true });
  const draft = definition("two-steps");
  const undo = (index: number, outcome = "undone") => ({
    turn: 1,
    index,
    op: "copy",
    outcome,
    status: outcome === "undone" ? 200 : 409,
    code: outcome === "undone" ? null : "AGENT_UNDO_SUPERSEDED",
  });
  const run = (undone: readonly unknown[], afterDigest: string) =>
    trace([{ applied: applied(["copy", "copy"]), draft: snapshot(draft, "d2", 2) }], {
      before: snapshot(draft, "d0", 0),
      undone,
      after: snapshot(draft, afterDigest, 2 + undone.length),
    });

  it("passes Undos run latest first that restore the digest before the turn", () => {
    expect(checks(run([undo(1), undo(0)], "d0"), expected)).toEqual([]);
  });

  it("fails a refused Undo, the wrong order, a draft left changed and nothing undone", () => {
    expect(checks(run([undo(1), undo(0, "failed")], "d1"), expected)).toEqual([
      "undo.refused",
      "undo.not-restored",
    ]);
    expect(checks(run([undo(0), undo(1)], "d0"), expected)).toEqual(["undo.order"]);
    expect(checks(run([], "d2"), expected)).toEqual(["undo.none"]);
  });
});
