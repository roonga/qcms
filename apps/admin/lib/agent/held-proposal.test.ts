import { describe, expect, it } from "vitest";

import type { DraftForm } from "../forms/types.ts";

import { conversationKeysToClear } from "./conversation-state.ts";
import { parseHeldCard, placementsToSave, ranSteps, type HeldCard } from "./held-card.ts";
import { heldLeave } from "./held-leave.ts";
import {
  canSave,
  discardStep,
  heldRows,
  heldStorageKey,
  overlayDraft,
  parseHeld,
  parseStoredHeld,
  proposedIds,
  serializeHeld,
  withoutRun,
  type HeldState,
} from "./held-proposal.ts";

const DRAFT: DraftForm = {
  formId: "frm_a",
  defaultLocale: "en",
  title: { en: "Quote" },
  steps: [
    { stepId: "stp_a", title: { en: "A" }, items: [{ questionId: "q_email", version: 1 }] },
    { stepId: "stp_b", title: { en: "B" }, items: [] },
  ],
  rules: [],
};

function definition(questionId: string, label: string) {
  return { questionId, type: "shortText", label: { en: label } };
}

const HELD: HeldState = {
  formId: "frm_a",
  proposal: {
    holdId: "hld_abcdefgh",
    token: "body.mac",
    steps: [
      {
        n: 0,
        kind: "question.create",
        args: { slug: "first", definition: definition("q_first", "First name") },
        placement: { stepId: "stp_a", position: 0 },
      },
      {
        n: 1,
        kind: "question.create",
        args: { slug: "last", definition: definition("q_last", "Last name") },
        placement: { stepId: "stp_b", position: 40 },
      },
      {
        n: 2,
        kind: "question.newVersion",
        args: { questionId: "q_email" },
        placement: { repin: true },
      },
    ],
  },
  targets: [
    { n: 0, kind: "question.create", questionId: "q_first", version: 1 },
    { n: 1, kind: "question.create", questionId: "q_last", version: 1 },
    { n: 2, kind: "question.newVersion", questionId: "q_email", version: 3 },
  ],
};

describe("the preview overlay", () => {
  it("places each new question at its position, clamps one past the end and repins a new version", () => {
    expect(overlayDraft(DRAFT, HELD).steps.map((step) => step.items)).toEqual([
      [
        { questionId: "q_first", version: 1 },
        { questionId: "q_email", version: 3 },
      ],
      [{ questionId: "q_last", version: 1 }],
    ]);
  });

  it("leaves the stored draft untouched and skips a placement whose step is gone", () => {
    const without: DraftForm = { ...DRAFT, steps: DRAFT.steps.slice(0, 1) };
    expect(overlayDraft(without, HELD).steps).toHaveLength(1);
    expect(DRAFT.steps[0]?.items).toEqual([{ questionId: "q_email", version: 1 }]);
    const rows = heldRows(HELD, without);
    expect(rows.map((row) => row.stepGone)).toEqual([false, true, false]);
    expect(canSave(HELD, without)).toBe(false);
    expect(canSave(HELD, DRAFT)).toBe(true);
  });

  it("makes a proposed new step once, at its position, and puts each of its questions on it", () => {
    const newStep = { stepId: "stp_contact", title: { en: "Contact" }, position: 1 };
    const held: HeldState = {
      ...HELD,
      proposal: {
        ...HELD.proposal,
        steps: [
          { ...HELD.proposal.steps[0]!, placement: { newStep } },
          { ...HELD.proposal.steps[1]!, placement: { newStep, position: 0 } },
        ],
      },
      targets: HELD.targets.slice(0, 2),
    };
    const parsed = parseHeld("frm_a", held.proposal, held.targets);
    expect(parsed?.proposal.steps.map((step) => step.placement)).toEqual([
      { newStep },
      { newStep, position: 0 },
    ]);
    const steps = overlayDraft(DRAFT, held).steps;
    expect(steps.map((step) => step.stepId)).toEqual(["stp_a", "stp_contact", "stp_b"]);
    expect(steps[1]).toEqual({
      stepId: "stp_contact",
      title: { en: "Contact" },
      items: [
        { questionId: "q_last", version: 1 },
        { questionId: "q_first", version: 1 },
      ],
    });
    expect(heldRows(held, DRAFT).every((row) => !row.stepGone)).toBe(true);
  });

  it("keeps a known change on a target and drops one it does not know", () => {
    const [first] = HELD.targets;
    const read = (change: unknown) =>
      parseHeld("frm_a", HELD.proposal, [{ ...first!, change }, ...HELD.targets.slice(1)])
        ?.targets[0];
    expect(read("optional")).toHaveProperty("change", "optional");
    expect(read("renamed")).not.toHaveProperty("change");
  });

  it("refuses a new step that names no id or carries a title that is not text", () => {
    const bad = (placement: unknown) =>
      parseHeld(
        "frm_a",
        { ...HELD.proposal, steps: [{ ...HELD.proposal.steps[0]!, placement } as never] },
        HELD.targets.slice(0, 1),
      );
    expect(bad({ newStep: { stepId: "", title: { en: "X" } } })).toBeUndefined();
    expect(bad({ newStep: { stepId: "stp_x", title: { en: 4 } } })).toBeUndefined();
    expect(bad({ newStep: { stepId: "stp_x", title: { en: "X" } }, position: -1 })).toBeUndefined();
  });

  it("marks every question a held step writes", () => {
    expect([...proposedIds(HELD)]).toEqual(["q_first", "q_last", "q_email"]);
    expect(proposedIds(undefined).size).toBe(0);
  });
});

describe("the held rows", () => {
  it("name each question by its label in the draft's locale", () => {
    expect(heldRows(HELD, DRAFT).map((row) => [row.label, row.type])).toEqual([
      ["First name", "shortText"],
      ["Last name", "shortText"],
      ["", ""],
    ]);
  });

  it("drop a discarded question, and the hold once nothing is left", () => {
    const one = discardStep(HELD, 1);
    expect(one?.proposal.steps.map((step) => step.n)).toEqual([0, 2]);
    expect(one?.targets.map((target) => target.n)).toEqual([0, 2]);
    expect(withoutRun(HELD, [0, 1, 2])).toBeUndefined();
    expect(withoutRun(HELD, [0])?.proposal.steps).toHaveLength(2);
  });
});

describe("tab storage", () => {
  it("reads an entry back for its own user only", () => {
    const raw = serializeHeld(HELD, "usr_a");
    expect(parseStoredHeld(raw, "usr_a")).toEqual(HELD);
    expect(parseStoredHeld(raw, "usr_b")).toBeUndefined();
    expect(parseStoredHeld("not json", "usr_a")).toBeUndefined();
    expect(parseStoredHeld(raw, "")).toBeUndefined();
  });

  it("drops an entry with one unreadable member", () => {
    const parsed = JSON.parse(serializeHeld(HELD, "usr_a")) as Record<string, unknown>;
    const broken = JSON.stringify({ ...parsed, targets: [{ n: 0 }] });
    expect(parseStoredHeld(broken, "usr_a")).toBeUndefined();
    expect(parseHeld("frm_a", { ...HELD.proposal, steps: [] }, HELD.targets)).toBeUndefined();
  });

  it("is keyed per user and form, and cleared at sign-out with the conversations", () => {
    const key = heldStorageKey("usr_a", "frm_a");
    expect(key).not.toBe(heldStorageKey("usr_a", "frm_b"));
    expect(conversationKeysToClear([key, "other", null])).toContain(key);
    expect(conversationKeysToClear([key, "other", null])).not.toContain("other");
  });
});

const CARD: HeldCard = {
  proposal: {
    proposalId: "prp_a",
    token: "t",
    steps: [],
    proposedAt: "",
    expiresAt: "",
    formId: "frm_a",
    currentEnvironment: "test",
  },
  steps: [0, 1, 2],
  placements: {
    formId: "frm_a",
    turnId: "edt_abcdefgh",
    edits: [0, 1, 2].map((n) => ({
      index: n,
      op: "question" as const,
      token: `tok${String(n)}`,
      definition: {},
      step: n,
      questionId: ["q_first", "q_last", "q_email"][n] ?? "",
      version: n === 2 ? 3 : 1,
    })),
  },
};

describe("saving the placements after the card", () => {
  it("keeps a placement's added flag from the card, and adds none the card did not send", () => {
    const step = {
      kind: "question.create",
      screen: "/questions",
      environment: "test",
      args: {},
      card: { titleKey: "agent.card.question.create.title" },
    };
    const wire = {
      ...CARD,
      proposal: { ...CARD.proposal, steps: [step, step, step] },
      placements: {
        ...CARD.placements,
        edits: CARD.placements.edits.map((edit) =>
          edit.step === 0 ? { ...edit, added: true } : edit,
        ),
      },
    };
    expect(parseHeldCard(wire)?.placements.edits.map((edit) => edit.added)).toEqual([
      true,
      undefined,
      undefined,
    ]);
  });

  it("saves every placement whose step ran, in order", () => {
    const ran = ranSteps(CARD, [
      { state: "done" },
      { state: "done" },
      { state: "done", version: 3 },
    ]);
    expect(placementsToSave(CARD, ran).edits.map((edit) => edit.step)).toEqual([0, 1, 2]);
  });

  it("stops at the first step that did not run, since each token binds the revision before it", () => {
    const ran = ranSteps(CARD, [{ state: "done" }, { state: "failed" }, { state: "not-run" }]);
    const saved = placementsToSave(CARD, ran);
    expect(saved.edits.map((edit) => edit.step)).toEqual([0]);
    expect(saved.skipped.map((edit) => edit.step)).toEqual([1, 2]);
  });

  it("skips a repin whose new version came out under another number", () => {
    const ran = ranSteps(CARD, [
      { state: "done" },
      { state: "done" },
      { state: "done", version: 4 },
    ]);
    expect(placementsToSave(CARD, ran).skipped.map((edit) => edit.step)).toEqual([2]);
  });
});

describe("leaving the builder with questions proposed", () => {
  const builder = "/forms/frm_a/build";

  it("asks before the publish screen, and before anywhere else", () => {
    expect(heldLeave(builder, "/forms/frm_a/publish?returnTo=x", 2)).toBe("publish");
    expect(heldLeave(builder, "/forms/frm_a", 2)).toBe("leave");
    expect(heldLeave(builder, "/forms/frm_a/preview", 2)).toBe("leave");
  });

  it("asks nothing with nothing proposed, or for the builder itself", () => {
    expect(heldLeave(builder, "/forms/frm_a", 0)).toBeUndefined();
    expect(heldLeave(builder, "/forms/frm_a/build#x", 1)).toBeUndefined();
  });
});
