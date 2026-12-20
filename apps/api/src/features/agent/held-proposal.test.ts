import { describe, expect, it } from "vitest";

import { parseFormDefinition, type FormDefinition, type QuestionId } from "@roonga/qcms-core";

import {
  applyHeldPlacements,
  heldBlockingIssues,
  heldCreatedIds,
  Placement,
  placementRefusal,
  referencedQuestionIds,
  resolveHeldSteps,
  type HeldStep,
  type LibraryLookup,
  type StoredVersion,
} from "./held-proposal.js";

function draft(): FormDefinition {
  const parsed = parseFormDefinition({
    formId: "frm_held",
    defaultLocale: "en",
    title: { en: "Quote" },
    steps: [
      { stepId: "stp_a", title: { en: "A" }, items: [{ questionId: "q_email", version: 1 }] },
      { stepId: "stp_b", title: { en: "B" }, items: [{ questionId: "q_note", version: 1 }] },
    ],
    rules: [],
  });
  if (!parsed.ok) throw new Error("fixture draft invalid");
  return parsed.value;
}

function definition(questionId: string, label: string) {
  return { questionId, type: "shortText", label: { en: label }, constraints: {} };
}

const LIBRARY: Readonly<Record<string, readonly StoredVersion[]>> = {
  q_email: [
    { version: 1, status: "published", definition: definition("q_email", "Email") },
    { version: 2, status: "draft", definition: definition("q_email", "Email address") },
  ],
};

const lookup: LibraryLookup = (questionId: QuestionId) =>
  Promise.resolve(LIBRARY[questionId] ?? []);

function create(n: number, questionId: string, stepId = "stp_b", position?: number): HeldStep {
  return {
    n,
    kind: "question.create",
    args: { slug: questionId.slice(2), definition: definition(questionId, questionId) },
    placement: Placement.parse({ stepId, ...(position === undefined ? {} : { position }) }),
  };
}

describe("a held step's placement", () => {
  it("is required where a step creates a question and refused where it changes a draft", () => {
    expect(placementRefusal("question.create", undefined, 0)).toContain("stepId");
    expect(
      placementRefusal("question.create", Placement.parse({ stepId: "stp_a" }), 0),
    ).toBeUndefined();
    expect(placementRefusal("question.newVersion", { repin: true }, 1)).toBeUndefined();
    expect(placementRefusal("question.newVersion", undefined, 1)).toBeUndefined();
    expect(
      placementRefusal("question.newVersion", Placement.parse({ stepId: "stp_a" }), 1),
    ).toContain("repin");
    expect(placementRefusal("question.saveDraft", { repin: true }, 2)).toContain("no placement");
  });
});

describe("resolving held steps against the library", () => {
  it("writes each new question as v1 and each new version after the newest stored one", async () => {
    const resolved = await resolveHeldSteps(
      [
        create(0, "q_first"),
        { n: 1, kind: "question.newVersion", args: { questionId: "q_email" } },
      ],
      lookup,
    );
    expect(resolved.ok && resolved.targets).toEqual([
      { n: 0, kind: "question.create", questionId: "q_first", version: 1 },
      { n: 1, kind: "question.newVersion", questionId: "q_email", version: 3 },
    ]);
    expect(resolved.ok && resolved.pending.map((entry) => entry.version)).toEqual([1, 3]);
  });

  it("refuses a create naming a question the library already holds, so nothing is shadowed", async () => {
    expect(await resolveHeldSteps([create(0, "q_email")], lookup)).toMatchObject({
      ok: false,
      n: 0,
    });
  });

  it("refuses a definition the question routes would refuse", async () => {
    const broken: HeldStep = {
      n: 0,
      kind: "question.create",
      args: { slug: "broken", definition: { questionId: "q_broken", type: "nonsense" } },
      placement: Placement.parse({ stepId: "stp_b" }),
    };
    expect(await resolveHeldSteps([broken], lookup)).toMatchObject({ ok: false, n: 0 });
  });

  it("changes a stored draft version in place and refuses a published one", async () => {
    const save = (version: number): HeldStep => ({
      n: 0,
      kind: "question.saveDraft",
      args: { questionId: "q_email", version, definition: definition("q_email", "Work email") },
    });
    expect(await resolveHeldSteps([save(2)], lookup)).toMatchObject({ ok: true });
    expect(await resolveHeldSteps([save(1)], lookup)).toMatchObject({ ok: false, n: 0 });
  });
});

describe("placing held questions", () => {
  it("pins each new question on its step and repins a new version, one edit each", async () => {
    const steps: HeldStep[] = [
      create(0, "q_first", "stp_b"),
      create(1, "q_last", "stp_a", 0),
      {
        n: 2,
        kind: "question.newVersion",
        args: { questionId: "q_email" },
        placement: { repin: true },
      },
    ];
    const resolved = await resolveHeldSteps(steps, lookup);
    if (!resolved.ok) throw new Error(resolved.reason);
    const placed = applyHeldPlacements(draft(), steps, resolved.targets);
    if (!placed.ok) throw new Error(placed.reason);
    expect(placed.edits.map((edit) => edit.n)).toEqual([0, 1, 2]);
    expect(placed.definition.steps.map((step) => step.items)).toEqual([
      [
        { questionId: "q_last", version: 1 },
        { questionId: "q_email", version: 3 },
      ],
      [
        { questionId: "q_note", version: 1 },
        { questionId: "q_first", version: 1 },
      ],
    ]);
  });

  it("names the placement whose step is gone", async () => {
    const steps = [create(0, "q_first", "stp_gone")];
    const resolved = await resolveHeldSteps(steps, lookup);
    if (!resolved.ok) throw new Error(resolved.reason);
    expect(applyHeldPlacements(draft(), steps, resolved.targets)).toMatchObject({
      ok: false,
      n: 0,
    });
  });
});

describe("what a held draft may carry", () => {
  it("is an unpublished pin, or a defect the draft already had", () => {
    expect(
      heldBlockingIssues(
        [
          { code: "UNPUBLISHED_QUESTION_PIN", message: "unpublished" },
          { code: "RULE_ORDER", message: "old" },
          { code: "DANGLING_QUESTION_REF", message: "dangling" },
        ] as never,
        [{ code: "RULE_ORDER", message: "old" }] as never,
      ),
    ).toEqual([{ code: "DANGLING_QUESTION_REF", message: "dangling" }]);
  });

  it("counts a message, so a second copy of one the draft already had is still refused", () => {
    const old = { code: "LOCALE_INCOMPLETE", message: "old" };
    expect(heldBlockingIssues([old, old] as never, [old] as never)).toEqual([old]);
  });

  it("knows the ids it creates and every id a draft names", () => {
    expect([...heldCreatedIds([create(0, "q_first")])]).toEqual(["q_first"]);
    expect([...referencedQuestionIds(draft())]).toEqual(["q_email", "q_note"]);
  });
});

describe("what a held draft rewrite changes", () => {
  const stored =
    (extra: Record<string, unknown>): LibraryLookup =>
    () =>
      Promise.resolve([
        {
          version: 1,
          status: "draft",
          definition: { ...definition("q_dob", "Date of birth"), required: true, ...extra },
        },
      ]);
  const rewrite = (changes: Record<string, unknown>): HeldStep => ({
    n: 0,
    kind: "question.saveDraft",
    args: {
      questionId: "q_dob",
      version: 1,
      definition: { ...definition("q_dob", "Date of birth"), required: true, ...changes },
    },
  });

  it("reads a required question made optional as optional, and the reverse as required", async () => {
    const optional = await resolveHeldSteps([rewrite({ required: false })], stored({}));
    expect(optional.ok && optional.targets[0]?.change).toBe("optional");
    const required = await resolveHeldSteps([rewrite({})], stored({ required: false }));
    expect(required.ok && required.targets[0]?.change).toBe("required");
  });

  it("reads a label or help change as wording, and a mixed change as neither", async () => {
    const wording = await resolveHeldSteps([rewrite({ label: { en: "Birth date" } })], stored({}));
    expect(wording.ok && wording.targets[0]?.change).toBe("wording");
    const mixed = await resolveHeldSteps(
      [rewrite({ label: { en: "Birth date" }, required: false })],
      stored({}),
    );
    expect(mixed.ok && mixed.targets[0]).not.toHaveProperty("change");
  });
});
