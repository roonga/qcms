import { describe, expect, it } from "vitest";

import { parseFormDefinition, type FormDefinition } from "@roonga/qcms-core";

import type { HeldGrant } from "../../membership/policy.js";
import { offeredActionKinds } from "../grant-filter.js";
import { argumentsDigest, verifyProposalToken } from "../proposal-token.js";
import { buildProposal, MAX_PLAN_STEPS, type ProposeInput, type ProposedStep } from "./propose.js";

const APP_KEY = "test-app-key-0123456789abcdefghijklmn";
const issuedAt = new Date("2026-10-31T09:00:00.000Z");

const PUBLISHER: HeldGrant = { roles: ["forms.publisher"], environments: ["test", "prod"] };
const PUBLISHER_TEST: HeldGrant = { roles: ["forms.publisher"], environments: ["test"] };
const EDITOR: HeldGrant = { roles: ["forms.editor"], environments: [] };
const VIEWER: HeldGrant = { roles: ["forms.viewer"], environments: [] };

function propose(args: {
  readonly steps: readonly ProposedStep[];
  readonly title?: string;
  readonly thenAnother?: boolean;
  readonly grants?: readonly HeldGrant[];
  readonly memberRole?: string;
  readonly current?: string;
  readonly requireSecondApprover?: boolean;
  readonly proposalsThisTurn?: number;
  readonly proposedDraft?: ProposeInput["proposedDraft"];
  readonly validate?: ProposeInput["validate"];
  readonly savedDraft?: ProposeInput["savedDraft"];
  readonly workspaceNames?: ProposeInput["workspaceNames"];
  readonly subjectAllows?: ProposeInput["subjectAllows"];
  readonly questionIdTaken?: ProposeInput["questionIdTaken"];
  readonly questionWorkspace?: ProposeInput["questionWorkspace"];
  readonly screenWorkspaceId?: string;
  readonly formWorkspaceId?: string;
  /** The builder by default, which is the one screen that may run a local kind. */
  readonly screen?: string;
}) {
  const grants = args.grants ?? [EDITOR, PUBLISHER];
  return buildProposal({
    steps: args.steps,
    ...(args.title === undefined ? {} : { title: args.title }),
    ...(args.thenAnother === undefined ? {} : { thenAnother: args.thenAnother }),
    ...(args.savedDraft === undefined ? {} : { savedDraft: args.savedDraft }),
    ...(args.workspaceNames === undefined ? {} : { workspaceNames: args.workspaceNames }),
    ...(args.subjectAllows === undefined ? {} : { subjectAllows: args.subjectAllows }),
    ...(args.questionIdTaken === undefined ? {} : { questionIdTaken: args.questionIdTaken }),
    ...(args.questionWorkspace === undefined ? {} : { questionWorkspace: args.questionWorkspace }),
    ...(args.screenWorkspaceId === undefined ? {} : { screenWorkspaceId: args.screenWorkspaceId }),
    ...(args.formWorkspaceId === undefined ? {} : { formWorkspaceId: args.formWorkspaceId }),
    ...(args.proposedDraft === undefined ? {} : { proposedDraft: args.proposedDraft }),
    validate: args.validate ?? (() => Promise.resolve({ issues: [], warnings: [] })),
    subject: "user_1",
    appKey: APP_KEY,
    current: args.current ?? "test",
    offered: offeredActionKinds({
      memberRole: args.memberRole,
      grants,
      environments: ["test", "prod"],
      current: args.current ?? "test",
      screen: args.screen ?? "/forms/[formId]",
    }),
    screen: args.screen ?? "/forms/[formId]",
    requireSecondApprover: args.requireSecondApprover ?? false,
    productionEnvironment: "prod",
    formId: "frm_a",
    issuedAt,
    proposalsThisTurn: args.proposalsThisTurn ?? 0,
  });
}

const publish: ProposedStep = {
  kind: "form.publish",
  args: { formId: "frm_a", environment: "test" },
};

const mint: ProposedStep = {
  kind: "link.mint",
  args: { formId: "frm_a", count: 20, expiresAt: "2026-11-30T00:00:00.000Z", oneTime: true },
};

function releaseTo(environment: string, version: unknown): ProposedStep {
  return { kind: "form.release", args: { formId: "frm_a", version, environment } };
}

describe("buildProposal: a step with more than one reference", () => {
  it("is refused at proposal time with a reason the model can act on", async () => {
    const outcome = await propose({
      steps: [
        publish,
        {
          kind: "form.release",
          args: {
            formId: "frm_a",
            version: { fromStep: 0, field: "version" },
            environment: { fromStep: 0, field: "version" },
          },
        },
      ],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("more than one");
  });

  it("accepts one reference per step", async () => {
    const outcome = await propose({
      steps: [publish, releaseTo("test", { fromStep: 0, field: "version" })],
    });
    expect(outcome.ok).toBe(true);
  });
});

describe("buildProposal: the caps (criterion 15)", () => {
  it("refuses a second proposal in one turn and says to use one plan (P1)", async () => {
    const outcome = await propose({ steps: [mint], proposalsThisTurn: 1 });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("one plan");
  });

  it("refuses a plan of more than 25 steps (P2)", async () => {
    const outcome = await propose({
      steps: Array.from({ length: MAX_PLAN_STEPS + 1 }, () => mint),
    });
    expect(outcome.ok).toBe(false);
  });

  it("accepts a plan of exactly 25 steps", async () => {
    const outcome = await propose({
      steps: Array.from({ length: MAX_PLAN_STEPS }, () => mint),
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses an empty step list", async () => {
    expect((await propose({ steps: [] })).ok).toBe(false);
  });
});

describe("buildProposal: the grant filter behind it (criterion 3)", () => {
  it("refuses every kind for a `forms.viewer` and tells the model to explain instead", async () => {
    const outcome = await propose({ steps: [mint], grants: [VIEWER] });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("Explain and navigate");
  });

  it("refuses a release step proposed by an editor holding no publisher group", async () => {
    const outcome = await propose({ steps: [releaseTo("prod", 3)], grants: [EDITOR] });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("Explain and navigate");
  });

  it("refuses a publish to prod for a publisher whose groups name `test` alone", async () => {
    const outcome = await propose({
      steps: [releaseTo("prod", 3)],
      grants: [EDITOR, PUBLISHER_TEST],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("prod");
  });

  it("refuses a name outside the registry without ending the turn", async () => {
    const outcome = await propose({ steps: [{ kind: "form.obliterate", args: {} }] });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("no action kind named");
  });
});

describe("buildProposal: the token it mints (criterion 1)", () => {
  it("binds the ordered steps, each with its own environment", async () => {
    const outcome = await propose({
      steps: [releaseTo("test", 3), releaseTo("prod", 3)],
      grants: [PUBLISHER],
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const verified = await verifyProposalToken(APP_KEY, outcome.proposal.token ?? "");
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.steps.map((step) => step.environment)).toEqual(["test", "prod"]);
    expect(verified.payload.pid).toBe(outcome.proposal.proposalId);
    expect(verified.payload.sub).toBe("user_1");
  });

  it("takes a switcher kind's environment from the turn's switcher, not its arguments", async () => {
    const outcome = await propose({ steps: [mint], current: "prod", grants: [PUBLISHER] });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[0]?.environment).toBe("prod");
  });

  it("keeps a reference symbolic rather than resolving it into the digest", async () => {
    const outcome = await propose({
      steps: [publish, releaseTo("test", { fromStep: 0, field: "version" })],
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[1]?.args.version).toEqual({ fromStep: 0, field: "version" });
  });

  it("refuses a reference to a later step or to a field that step cannot return", async () => {
    const forward = await propose({
      steps: [releaseTo("test", { fromStep: 1, field: "version" }), publish],
    });
    expect(forward.ok).toBe(false);

    const unknownField = await propose({
      steps: [publish, releaseTo("test", { fromStep: 0, field: "secret" })],
    });
    expect(unknownField.ok).toBe(false);
    if (unknownField.ok) return;
    expect(unknownField.reason).toContain("does not return a field");
  });

  it("gives every proposal a distinct id", async () => {
    const one = await propose({ steps: [mint] });
    const two = await propose({ steps: [mint] });
    expect(one.ok && two.ok).toBe(true);
    if (!one.ok || !two.ok) return;
    expect(one.proposal.proposalId).not.toBe(two.proposal.proposalId);
  });

  it("expires ten minutes after it is proposed", async () => {
    const outcome = await propose({ steps: [mint] });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(Date.parse(outcome.proposal.expiresAt) - Date.parse(outcome.proposal.proposedAt)).toBe(
      600_000,
    );
  });
});

describe("buildProposal: never weaker than the screen (criterion 9)", () => {
  it("refuses a publish-then-release-to-prod plan while the second approval switch is on", async () => {
    const outcome = await propose({
      steps: [publish, releaseTo("prod", { fromStep: 0, field: "version" })],
      grants: [EDITOR, PUBLISHER],
      requireSecondApprover: true,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("Second approval on for a publish to production");
  });

  it("offers the same plan with the switch off", async () => {
    const outcome = await propose({
      steps: [publish, releaseTo("prod", { fromStep: 0, field: "version" })],
      grants: [EDITOR, PUBLISHER],
      requireSecondApprover: false,
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses a publish straight into prod while the switch is on", async () => {
    const outcome = await propose({
      steps: [{ kind: "form.publish", args: { formId: "frm_a", environment: "prod" } }],
      grants: [EDITOR, PUBLISHER],
      requireSecondApprover: true,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("Second approval on for a publish to production");
  });

  it("leaves a publish-then-release-to-test plan alone with the switch on", async () => {
    const outcome = await propose({
      steps: [publish, releaseTo("test", { fromStep: 0, field: "version" })],
      requireSecondApprover: true,
    });
    expect(outcome.ok).toBe(true);
  });
});

describe("buildProposal: the card's own data (criterion 5)", () => {
  it("carries the admin's template keys rather than any model text", async () => {
    const outcome = await propose({ steps: [mint] });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const [step] = outcome.proposal.steps;
    expect(step?.card.titleKey).toBe("agent.card.link.mint.title");
    expect(step?.card.consequenceKeys.length).toBeGreaterThan(0);
  });

  it("displays every argument the step will run with, in full", async () => {
    const outcome = await propose({ steps: [mint] });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[0]?.args).toEqual(mint.args);
  });

  it("refuses arguments the kind's own schema does not accept", async () => {
    const outcome = await propose({
      steps: [{ kind: "link.mint", args: { formId: "frm_a", count: 20 } }],
    });
    expect(outcome.ok).toBe(false);
  });

  it("refuses a required argument given in neither args nor references", async () => {
    const outcome = await propose({
      steps: [publish, { kind: "form.release", args: { formId: "frm_a", environment: "test" } }],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toMatch(/Step 2's arguments are invalid/);
    expect(outcome.reason).toContain("version");
  });
});

describe("buildProposal: a referenced step's other arguments", () => {
  it("checks every argument the step does not defer to an earlier result", async () => {
    const outcome = await propose({
      steps: [
        publish,
        {
          kind: "form.release",
          args: {
            formId: "frm_a",
            version: { fromStep: 0, field: "version" },
            environment: "test",
            fromEnvironment: 7,
          },
        },
      ],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("arguments are invalid");
  });

  it("refuses an unknown argument beside a reference", async () => {
    const outcome = await propose({
      steps: [
        publish,
        {
          kind: "form.release",
          args: {
            formId: "frm_a",
            version: { fromStep: 0, field: "version" },
            environment: "test",
            approve: true,
          },
        },
      ],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("arguments are invalid");
  });

  it("refuses a reference whose own shape is wrong", async () => {
    const outcome = await propose({
      steps: [publish, releaseTo("test", { fromStep: 0, field: "version", resolve: "now" })],
    });
    expect(outcome.ok).toBe(false);
  });
});

describe("buildProposal: the one field a step's audit row records", () => {
  it("refuses a reference to a release step's environment, which no row verifies", async () => {
    const outcome = await propose({
      steps: [
        releaseTo("test", 3),
        {
          kind: "form.release",
          args: {
            formId: "frm_a",
            version: 3,
            environment: { fromStep: 0, field: "environment" },
          },
        },
      ],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain('does not return a field named "environment"');
  });
});

describe("buildProposal: `link.mint`'s expiry is the instant the request carries", () => {
  it("accepts the full UTC instant the descriptor advertises", async () => {
    const outcome = await propose({ steps: [mint] });
    expect(outcome.ok).toBe(true);
  });

  it("refuses a calendar day, which the mint dialog would widen before posting it", async () => {
    const outcome = await propose({
      steps: [
        {
          kind: "link.mint",
          args: { formId: "frm_a", count: 2, expiresAt: "2026-12-31", oneTime: true },
        },
      ],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("arguments are invalid");
  });
});

const applyDraft: ProposedStep = { kind: "apply-draft", args: { formId: "frm_a" } };

/** A draft as `form.saveDraft` carries it: everything but the form id, which the step names. */
function draftBody(): Record<string, unknown> {
  const rest = { ...(draftFixture("frm_a") as unknown as Record<string, unknown>) };
  delete rest["formId"];
  return rest;
}

function draftFixture(formId: string): FormDefinition {
  const parsed = parseFormDefinition({
    formId,
    defaultLocale: "en",
    title: { en: "Quote" },
    steps: [
      {
        stepId: "stp_start",
        title: { en: "Start" },
        items: [{ questionId: "q_name", version: 1 }],
      },
    ],
    rules: [],
  });
  if (!parsed.ok) throw new Error(`fixture draft did not parse: ${JSON.stringify(parsed.error)}`);
  return parsed.value;
}

const WARNING = {
  code: "MULTICHOICE_SAME_STEP_TARGET",
  message: "This rule reveals a question on the step it reads from.",
} as never;

describe("buildProposal: the kind that applies a proposed draft", () => {
  it("carries the draft and the server's own two advisory lists on the step", async () => {
    const outcome = await propose({
      steps: [applyDraft],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
      validate: () => Promise.resolve({ issues: [], warnings: [WARNING] }),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const step = outcome.proposal.steps[0];
    expect(step?.local).toBe(true);
    expect(step?.draft?.definition.formId).toBe("frm_a");
    expect(step?.draft?.issues).toEqual([]);
    expect(step?.draft?.warnings).toEqual([WARNING]);
  });

  it("mints no token for it, because it reaches no route", async () => {
    const outcome = await propose({
      steps: [applyDraft],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.token).toBeUndefined();
  });

  it("keeps the token's step indexes those of the steps it binds", async () => {
    const outcome = await propose({
      steps: [applyDraft, publish],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const token = outcome.proposal.token;
    expect(token).toBeDefined();
    const verified = await verifyProposalToken(APP_KEY, token ?? "");
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.steps.map((step) => step.kind)).toEqual(["form.publish"]);
  });

  it("is refused when the turn proposed no draft", async () => {
    const outcome = await propose({ steps: [applyDraft] });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("propose_draft");
  });

  it("is refused when it names a form other than the one the draft is for", async () => {
    const outcome = await propose({
      steps: [applyDraft],
      proposedDraft: { definition: draftFixture("frm_other"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("a different form");
  });

  it("applies the draft once in a plan", async () => {
    const outcome = await propose({
      steps: [applyDraft, applyDraft],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("once");
  });

  it("is refused for a caller who may not write the draft", async () => {
    const outcome = await propose({
      steps: [applyDraft],
      grants: [VIEWER],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("form: write");
  });
});

describe("buildProposal: a reference in a plan whose earlier step carries no token", () => {
  it("digests the reference in token-index terms while the card keeps the plan's own", async () => {
    const outcome = await propose({
      steps: [applyDraft, publish, releaseTo("test", { fromStep: 1, field: "version" })],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.proposal.steps[2]?.args.version).toEqual({ fromStep: 1, field: "version" });

    const verified = await verifyProposalToken(APP_KEY, outcome.proposal.token ?? "");
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.steps.map((step) => step.kind)).toEqual([
      "form.publish",
      "form.release",
    ]);
    expect(verified.payload.steps[1]?.argsDigest).toBe(
      await argumentsDigest({
        formId: "frm_a",
        version: { fromStep: 0, field: "version" },
        environment: "test",
      }),
    );
  });

  it("leaves a plan without a local step digesting the plan's own indexes", async () => {
    const outcome = await propose({
      steps: [publish, releaseTo("test", { fromStep: 0, field: "version" })],
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const verified = await verifyProposalToken(APP_KEY, outcome.proposal.token ?? "");
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.steps[1]?.argsDigest).toBe(
      await argumentsDigest({
        formId: "frm_a",
        version: { fromStep: 0, field: "version" },
        environment: "test",
      }),
    );
  });

  it("refuses a reference to the local step itself, which records no row", async () => {
    const outcome = await propose({
      steps: [applyDraft, releaseTo("test", { fromStep: 0, field: "changes" })],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("completes on the screen itself");
  });
});

describe("buildProposal: publishing the questions a saved draft pins (issue #1205)", () => {
  const PINS = [
    { questionId: "q_given_name", version: 1 },
    { questionId: "q_family_name", version: 1 },
  ];

  function publishQuestion(questionId: string, version: number): ProposedStep {
    return { kind: "question.publish", args: { questionId, version } };
  }

  const DRAFT_REVISION = 7;

  const saved = () => Promise.resolve({ revision: DRAFT_REVISION, pins: PINS });

  it("accepts one step per pinned version, then the form's own publish", async () => {
    const outcome = await propose({
      steps: [publishQuestion("q_given_name", 1), publishQuestion("q_family_name", 1), publish],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps.map((step) => step.kind)).toStrictEqual([
      "question.publish",
      "question.publish",
      "form.publish",
    ]);
    const verified = await verifyProposalToken(APP_KEY, outcome.proposal.token ?? "");
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    // Its own digest per question, which is what one audit row per question rests on.
    expect(verified.payload.steps[0]?.argsDigest).toBe(
      await argumentsDigest({ questionId: "q_given_name", version: 1 }),
    );
    expect(verified.payload.steps[1]?.argsDigest).not.toBe(verified.payload.steps[0]?.argsDigest);
  });

  it("fits a realistic form: twenty questions and the form, inside the plan cap", async () => {
    const many = Array.from({ length: 20 }, (_, index) => ({
      questionId: `q_pinned_${String(index)}`,
      version: 1,
    }));
    const outcome = await propose({
      steps: [...many.map((pin) => publishQuestion(pin.questionId, 1)), publish],
      savedDraft: () => Promise.resolve({ revision: 4, pins: many }),
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses a question the saved draft does not pin, and names what it does", async () => {
    const outcome = await propose({
      steps: [publishQuestion("q_somebody_elses", 1), publish],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("does not");
    expect(outcome.reason).toContain("q_given_name@v1");
    expect(outcome.reason).toContain("its own page in the library");
  });

  it("refuses a version the saved draft does not pin, for a question it does", async () => {
    const outcome = await propose({
      steps: [publishQuestion("q_given_name", 2), publish],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(false);
  });

  it("refuses a reference in place of the version, which cannot be checked against the pins", async () => {
    const outcome = await propose({
      steps: [
        { kind: "question.newVersion", args: { questionId: "q_given_name" } },
        {
          kind: "question.publish",
          args: { questionId: "q_given_name", version: { fromStep: 0, field: "version" } },
        },
        publish,
      ],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(false);
  });

  it("refuses the kind outright where the screen cannot report the draft's pins", async () => {
    const outcome = await propose({ steps: [publishQuestion("q_given_name", 1), publish] });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("cannot say which question versions");
  });

  it("leaves the question's own page alone: no pin set is consulted there", async () => {
    const outcome = await propose({
      steps: [publishQuestion("q_anything", 3)],
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses a plan that publishes the form before a question it pins", async () => {
    const outcome = await propose({
      steps: [publish, publishQuestion("q_given_name", 1)],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("before step 2");
  });

  it("binds the whole plan to the revision the pins were read at", async () => {
    const outcome = await propose({
      steps: [publishQuestion("q_given_name", 1), publish],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const verified = await verifyProposalToken(APP_KEY, outcome.proposal.token ?? "");
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.draftRevision).toBe(DRAFT_REVISION);
    expect(verified.payload.formId).toBe("frm_a");
  });

  it("binds no revision when no step is checked against the draft's pins", async () => {
    const outcome = await propose({ steps: [publish], savedDraft: saved });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const verified = await verifyProposalToken(APP_KEY, outcome.proposal.token ?? "");
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.draftRevision).toBeUndefined();
  });

  it("refuses a token step after the form publish, which would outlive the bound draft", async () => {
    const outcome = await propose({
      steps: [
        publishQuestion("q_given_name", 1),
        publish,
        { kind: "form.settings", args: { formId: "frm_a", challengeRequired: true } },
      ],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("deletes the saved draft");
    expect(outcome.reason).toContain("step 3");
  });

  it("accepts the same plan with the form publish last", async () => {
    const outcome = await propose({
      steps: [
        { kind: "form.settings", args: { formId: "frm_a", challengeRequired: true } },
        publishQuestion("q_given_name", 1),
        publish,
      ],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
  });

  it("leaves a plan bound to no revision free to act after the form publish", async () => {
    const outcome = await propose({
      steps: [
        publish,
        { kind: "form.settings", args: { formId: "frm_a", challengeRequired: true } },
      ],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
  });

  // A plan with no form publish reads no pin set and binds no revision, so a draft write
  // inside it strands nothing.
  it("leaves a draft write free where the plan binds no revision", async () => {
    const outcome = await propose({
      steps: [applyDraft, publishQuestion("q_given_name", 1)],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses a token step after a draft write in a plan that is bound", async () => {
    const outcome = await propose({
      steps: [
        { kind: "form.saveDraft", args: { formId: "frm_a", definition: draftBody() } },
        publishQuestion("q_given_name", 1),
        publish,
      ],
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("saves the form's draft");
    expect(outcome.reason).toContain("step 2");
  });

  it("refuses apply-draft before the publishes even with the form publish last", async () => {
    const outcome = await propose({
      steps: [applyDraft, publishQuestion("q_given_name", 1), publish],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(false);
  });

  it("accepts apply-draft after the bound publishes, where nothing runs on the moved revision", async () => {
    const outcome = await propose({
      steps: [publishQuestion("q_given_name", 1), applyDraft],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
  });

  it("leaves a plan bound to no revision free to publish after apply-draft", async () => {
    const outcome = await propose({
      steps: [applyDraft, publish],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
  });

  it("accepts apply-draft alone", async () => {
    const outcome = await propose({
      steps: [applyDraft],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
      savedDraft: saved,
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses the kind when the form has no saved draft to read a revision from", async () => {
    const outcome = await propose({
      steps: [publishQuestion("q_given_name", 1), publish],
      savedDraft: () => Promise.resolve(undefined),
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("no saved draft");
  });
});

describe("buildProposal: the route's own definition check, before any card", () => {
  const phone = (pattern: string) => ({
    questionId: "q_phone",
    type: "shortText",
    label: { en: "Phone" },
    required: true,
    constraints: { pattern },
  });

  it("refuses a pattern a browser cannot compile and names the spelling to use", async () => {
    const outcome = await propose({
      steps: [
        { kind: "question.create", args: { slug: "phone", definition: phone("^[0-9 ()-]+$") } },
      ],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("constraints.pattern");
    expect(outcome.reason).toContain("'v' flag");
    // The suggestion the authoring boundary derived, so the model corrects itself in one go.
    expect(outcome.reason).toContain("\\(");
    expect(outcome.reason).toContain("propose the plan again");
  });

  it("accepts the escaped spelling of the same pattern", async () => {
    const outcome = await propose({
      steps: [
        {
          kind: "question.create",
          args: { slug: "phone", definition: phone("^\\+?[0-9 \\(\\)\\-]{7,20}$") },
        },
      ],
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses a definition the kernel will not parse, naming the question", async () => {
    const outcome = await propose({
      steps: [
        { kind: "question.create", args: { slug: "broken", definition: { questionId: "q_x" } } },
      ],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("q_x");
  });
});

describe("buildProposal: a plan that creates a form and its questions", () => {
  const question = {
    questionId: "q_new_one",
    type: "shortText",
    label: { en: "New one" },
    required: false,
    constraints: {},
  };

  function createPlan(): readonly ProposedStep[] {
    return [
      { kind: "form.create", args: { slug: "new-form", defaultLocale: "en" } },
      { kind: "question.create", args: { slug: "new-one", definition: question } },
      {
        kind: "form.saveDraft",
        args: {
          formId: { fromStep: 0, field: "formId" },
          definition: {
            defaultLocale: "en",
            title: { en: "New form" },
            steps: [
              {
                stepId: "stp_one",
                title: { en: "One" },
                items: [{ questionId: "q_new_one", version: 1 }],
              },
            ],
            rules: [],
          },
        },
      },
    ];
  }

  it("accepts the three steps and signs one token for them", async () => {
    const outcome = await propose({ steps: createPlan(), screen: "/forms" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps.map((step) => step.kind)).toEqual([
      "form.create",
      "question.create",
      "form.saveDraft",
    ]);
    const verified = await verifyProposalToken(APP_KEY, outcome.proposal.token ?? "");
    expect(verified.ok).toBe(true);
  });

  it("validates the draft against the questions its own earlier steps create", async () => {
    let seen: unknown;
    const outcome = await propose({
      steps: createPlan(),
      screen: "/forms",
      validate: (_definition, pending) => {
        seen = pending;
        return Promise.resolve({ issues: [], warnings: [] });
      },
    });
    expect(outcome.ok).toBe(true);
    expect(seen).toEqual([{ questionId: "q_new_one", version: 1, definition: question }]);
  });

  it("tells the card which step creates each new question", async () => {
    const outcome = await propose({ steps: createPlan(), screen: "/forms" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[2]?.draft?.createdBy).toEqual([
      { questionId: "q_new_one", step: 1 },
    ]);
  });

  it("binds the draft without its form id, which the create step mints", async () => {
    const outcome = await propose({ steps: createPlan(), screen: "/forms" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const bound = outcome.proposal.steps[2]?.args["definition"] as Record<string, unknown>;
    expect(Object.keys(bound).sort()).toEqual(["defaultLocale", "rules", "steps", "title"]);
  });

  it("refuses a plan whose draft has a problem the plan does not fix", async () => {
    const outcome = await propose({
      steps: createPlan(),
      screen: "/forms",
      validate: () =>
        Promise.resolve({
          issues: [{ code: "BACKWARD_RULE_TARGET", message: "A rule targets an earlier step" }],
          warnings: [],
        } as never),
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("A rule targets an earlier step");
    expect(outcome.reason).toContain("THIS plan");
  });

  it("is not refused by an unpublished pin, whoever pinned it", async () => {
    const outcome = await propose({
      steps: createPlan(),
      screen: "/forms",
      validate: () =>
        Promise.resolve({
          issues: [
            {
              code: "UNPUBLISHED_QUESTION_PIN",
              message: "pins an unpublished version",
              path: { question: "q_somebody_elses" },
            },
          ],
          warnings: [],
        } as never),
    });
    expect(outcome.ok).toBe(true);
  });
});

describe("buildProposal: one plan may fix a pinned question and change the draft", () => {
  const fixed = {
    questionId: "q_old_one",
    type: "longText",
    label: { en: "Old one" },
    required: true,
    constraints: { maxLength: 100 },
  };

  it("treats a question the plan rewrites as the pending definition for its version", async () => {
    let seen: unknown;
    const outcome = await propose({
      steps: [
        {
          kind: "question.saveDraft",
          args: { questionId: "q_old_one", version: 3, definition: fixed },
        },
        { kind: "form.saveDraft", args: { formId: "frm_a", definition: draftBody() } },
      ],
      validate: (_definition, pending) => {
        seen = pending;
        return Promise.resolve({ issues: [], warnings: [] });
      },
    });
    expect(outcome.ok).toBe(true);
    expect(seen).toEqual([{ questionId: "q_old_one", version: 3, definition: fixed }]);
  });

  it("does not call a rewritten question new, since the plan creates none", async () => {
    const outcome = await propose({
      steps: [
        {
          kind: "question.saveDraft",
          args: { questionId: "q_old_one", version: 3, definition: fixed },
        },
        { kind: "form.saveDraft", args: { formId: "frm_a", definition: draftBody() } },
      ],
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[1]?.draft?.newQuestions).toEqual([]);
    expect(outcome.proposal.steps[1]?.draft?.createdBy).toEqual([]);
  });
});

describe("buildProposal: one Confirm covers one context", () => {
  it("refuses a plan mixing an authoring kind with an operational one", async () => {
    const outcome = await propose({
      steps: [publish, { kind: "form.close", args: { formId: "frm_a" } }],
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("mixes authoring");
    expect(outcome.reason).toContain("two plans");
  });

  it("accepts a plan of operational kinds alone", async () => {
    const outcome = await propose({
      steps: [mint, { kind: "form.close", args: { formId: "frm_a" } }],
    });
    expect(outcome.ok).toBe(true);
  });

  it("accepts a plan that spans authoring and administration", async () => {
    const outcome = await propose({
      steps: [
        { kind: "form.settings", args: { formId: "frm_a", challengeRequired: true } },
        {
          kind: "workspace.settings",
          args: { workspaceId: "wsp_a", requireSecondApprover: true },
        },
      ],
      grants: [EDITOR, PUBLISHER],
      memberRole: "forms.owner",
    });
    expect(outcome.ok).toBe(true);
  });
});

describe("buildProposal: a local kind is refused away from its own screen", () => {
  it("names the screen that runs it and the kinds that work from anywhere", async () => {
    const outcome = await propose({
      steps: [applyDraft],
      screen: "/forms",
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("/forms/[formId] screen itself");
    expect(outcome.reason).toContain("form.saveDraft");
  });

  it("still says it is a permission when the caller holds no cell for it", async () => {
    const outcome = await propose({
      steps: [applyDraft],
      grants: [VIEWER],
      proposedDraft: { definition: draftFixture("frm_a"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("form: write");
  });

  it("refuses an apply-draft naming a form other than the screen's own", async () => {
    const outcome = await propose({
      steps: [{ kind: "apply-draft", args: { formId: "frm_other" } }],
      proposedDraft: { definition: draftFixture("frm_other"), newQuestions: [] },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("other than the one this screen has open");
  });
});

describe("buildProposal: the workspace names a card shows", () => {
  it("carries the names of the workspaces its own arguments name", async () => {
    const outcome = await propose({
      steps: [
        { kind: "form.create", args: { slug: "named", defaultLocale: "en", workspaceId: "wsp_a" } },
      ],
      screen: "/forms",
      workspaceNames: (ids) =>
        Promise.resolve(ids.map((workspaceId) => ({ workspaceId, name: "Clinic forms" }))),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.workspaces).toEqual([{ workspaceId: "wsp_a", name: "Clinic forms" }]);
  });

  it("carries none where no step names a workspace", async () => {
    const outcome = await propose({
      steps: [publish],
      workspaceNames: () => Promise.resolve([{ workspaceId: "wsp_a", name: "Clinic forms" }]),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.workspaces).toBeUndefined();
  });
});

describe("buildProposal: a draft is validated against the steps that run before it", () => {
  const question = {
    questionId: "q_later",
    type: "shortText",
    label: { en: "Later" },
    required: false,
    constraints: {},
  };

  const draftStep: ProposedStep = {
    kind: "form.saveDraft",
    args: { formId: "frm_a", definition: draftBody() },
  };

  const createStep: ProposedStep = {
    kind: "question.create",
    args: { slug: "later", definition: question },
  };

  it("counts a question an earlier step creates", async () => {
    let seen: unknown;
    const outcome = await propose({
      steps: [createStep, draftStep],
      validate: (_definition, pending) => {
        seen = pending;
        return Promise.resolve({ issues: [], warnings: [] });
      },
    });
    expect(outcome.ok).toBe(true);
    expect(seen).toHaveLength(1);
  });

  // A save placed before the create stores a draft that pins a question nothing has made
  // yet, so the verdict the card shows must not pretend otherwise.
  it("counts none from a step that runs after the save", async () => {
    let seen: unknown;
    const outcome = await propose({
      steps: [draftStep, createStep],
      validate: (_definition, pending) => {
        seen = pending;
        return Promise.resolve({ issues: [], warnings: [] });
      },
    });
    expect(outcome.ok).toBe(true);
    expect(seen).toEqual([]);
  });
});

describe("buildProposal: the subject a step names is checked before its draft is read", () => {
  const draftStep = (formId: unknown): ProposedStep => ({
    kind: "form.saveDraft",
    args: { formId, definition: draftBody() },
  });

  it("refuses a draft save to a form this caller may not write", async () => {
    let validated = false;
    const outcome = await propose({
      steps: [draftStep("frm_someone_elses")],
      subjectAllows: () => Promise.resolve(false),
      validate: () => {
        validated = true;
        return Promise.resolve({ issues: [], warnings: [] });
      },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("frm_someone_elses");
    expect(outcome.reason).toContain("form: write");
    // Refused before the draft is read, so no unauthorised form is touched to decide it.
    expect(validated).toBe(false);
  });

  it("accepts one to a form this caller may write", async () => {
    const outcome = await propose({
      steps: [draftStep("frm_a")],
      subjectAllows: () => Promise.resolve(true),
    });
    expect(outcome.ok).toBe(true);
  });

  it("asks for every cell the kind's route requires, on the subject that step names", async () => {
    const asked: unknown[] = [];
    const outcome = await propose({
      steps: [publish],
      screen: "/forms",
      subjectAllows: (request) => {
        asked.push(request);
        return Promise.resolve(true);
      },
    });
    expect(outcome.ok).toBe(true);
    expect(asked).toEqual([
      {
        cells: [
          { resource: "form", action: "publish" },
          { resource: "form", action: "write" },
          { resource: "release", action: "create" },
        ],
        environment: "test",
        subject: { formId: "frm_a" },
      },
    ]);
  });

  it("asks in the environment the step binds, not the one the switcher names", async () => {
    const asked: unknown[] = [];
    const outcome = await propose({
      steps: [releaseTo("prod", 3)],
      current: "test",
      screen: "/forms",
      subjectAllows: (request) => {
        asked.push(request.environment);
        return Promise.resolve(true);
      },
    });
    expect(outcome.ok).toBe(true);
    expect(asked).toEqual(["prod"]);
  });

  it("refuses a workspace administration step naming a workspace this caller cannot reach", async () => {
    const outcome = await propose({
      steps: [
        {
          kind: "access.grant",
          args: { workspaceId: "wsp_elsewhere", teamId: "grp_v", email: "sam@qcms.test" },
        },
      ],
      grants: [{ roles: ["forms.owner"], environments: [] }],
      screen: "/workspaces/[workspaceId]/access-groups",
      subjectAllows: (request) =>
        Promise.resolve(
          "workspaceId" in request.subject && request.subject.workspaceId !== "wsp_elsewhere",
        ),
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("wsp_elsewhere");
    expect(outcome.reason).toContain("membership: write");
  });

  it("asks about the creating step's own workspace for a form the plan creates", async () => {
    const asked: unknown[] = [];
    const outcome = await propose({
      steps: [
        {
          kind: "form.create",
          args: { slug: "new-one", defaultLocale: "en", workspaceId: "wsp_b" },
        },
        draftStep({ fromStep: 0, field: "formId" }),
      ],
      screen: "/forms",
      subjectAllows: (request) => {
        asked.push(request.subject);
        return Promise.resolve("workspaceId" in request.subject);
      },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(asked).toEqual([{ workspaceId: "wsp_b" }, { createdInWorkspace: "wsp_b" }]);
    expect(outcome.reason).toContain("what step 1 creates");
  });

  it("refuses the create itself in a workspace the caller may not create forms in", async () => {
    const asked: unknown[] = [];
    const outcome = await propose({
      steps: [
        {
          kind: "form.create",
          args: { slug: "new-one", defaultLocale: "en", workspaceId: "wsp_b" },
        },
        draftStep({ fromStep: 0, field: "formId" }),
      ],
      screen: "/forms",
      subjectAllows: (request) => {
        asked.push(request.subject);
        return Promise.resolve(false);
      },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(asked).toEqual([{ workspaceId: "wsp_b" }]);
    expect(outcome.reason).toContain("Step 1 acts on wsp_b");
    expect(outcome.reason).toContain("form: write");
  });

  const createThenPublish: readonly ProposedStep[] = [
    { kind: "form.create", args: { slug: "new-one", defaultLocale: "en" } },
    {
      kind: "form.publish",
      args: { formId: { fromStep: 0, field: "formId" }, environment: "test" },
    },
  ];

  it("asks about the screen's workspace for a form created there", async () => {
    const asked: unknown[] = [];
    const outcome = await propose({
      steps: createThenPublish,
      screen: "/forms",
      screenWorkspaceId: "wsp_screen",
      subjectAllows: (request) => {
        asked.push(request.subject);
        return Promise.resolve(true);
      },
    });
    expect(outcome.ok).toBe(true);
    expect(asked).toEqual([{ workspaceId: "wsp_screen" }, { createdInWorkspace: "wsp_screen" }]);
  });

  it("refuses publishing a form created in a screen workspace the caller may not publish in", async () => {
    const outcome = await propose({
      steps: createThenPublish,
      screen: "/forms",
      screenWorkspaceId: "wsp_screen",
      subjectAllows: (request) =>
        Promise.resolve(
          !(
            "createdInWorkspace" in request.subject &&
            request.cells.some((cell) => cell.action === "publish")
          ),
        ),
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("Step 2 acts on what step 1 creates");
    expect(outcome.reason).toContain("form: publish");
  });

  it("refuses a create whose questionId has been used before (R6)", async () => {
    const outcome = await propose({
      steps: [
        {
          kind: "question.create",
          args: {
            slug: "taken",
            definition: {
              questionId: "q_taken",
              type: "shortText",
              label: { en: "Taken" },
              required: false,
              constraints: {},
            },
          },
        },
      ],
      questionIdTaken: (questionId) => Promise.resolve(questionId === "q_taken"),
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("q_taken");
    expect(outcome.reason).toContain("never reused");
  });

  it("accepts a create whose questionId is free", async () => {
    const outcome = await propose({
      steps: [
        {
          kind: "question.create",
          args: {
            slug: "fresh",
            definition: {
              questionId: "q_fresh",
              type: "shortText",
              label: { en: "Fresh" },
              required: false,
              constraints: {},
            },
          },
        },
      ],
      questionIdTaken: () => Promise.resolve(false),
    });
    expect(outcome.ok).toBe(true);
  });

  const freshCreate: ProposedStep = {
    kind: "question.create",
    args: {
      slug: "fresh",
      definition: {
        questionId: "q_fresh",
        type: "shortText",
        label: { en: "Fresh" },
        required: false,
        constraints: {},
      },
    },
  };

  it("defaults a create on a form's screen to that form's workspace", async () => {
    const outcome = await propose({ steps: [freshCreate], formWorkspaceId: "wsp_form" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[0]?.args["workspaceId"]).toBe("wsp_form");
  });

  it("takes no workspace for a create from the screen's own subject off a form's screens", async () => {
    const outcome = await propose({
      steps: [freshCreate],
      screen: "/questions",
      screenWorkspaceId: "wsp_screen",
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[0]?.args["workspaceId"]).toBeUndefined();
  });

  it("keeps a workspace the create names over the form's", async () => {
    const outcome = await propose({
      steps: [{ ...freshCreate, args: { ...freshCreate.args, workspaceId: "wsp_named" } }],
      formWorkspaceId: "wsp_form",
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.steps[0]?.args["workspaceId"]).toBe("wsp_named");
  });
});

describe("buildProposal: a question step writes where the form may pin from", () => {
  const WORKSPACES: Readonly<Record<string, boolean>> = {
    wsp_form: false,
    wsp_library: true,
    wsp_other: false,
  };

  const questionWorkspace: ProposeInput["questionWorkspace"] = (request) => {
    const named =
      request.workspaceId ?? (request.questionId === "q_other" ? "wsp_other" : "wsp_form");
    const isShared = WORKSPACES[named];
    return Promise.resolve(isShared === undefined ? undefined : { workspaceId: named, isShared });
  };

  const definition = {
    questionId: "q_fresh",
    type: "shortText",
    label: { en: "Fresh" },
    required: false,
    constraints: {},
  };

  function create(workspaceId?: string): ProposedStep {
    return {
      kind: "question.create",
      args: { slug: "fresh", definition, ...(workspaceId === undefined ? {} : { workspaceId }) },
    };
  }

  function refusal(outcome: Awaited<ReturnType<typeof propose>>): string {
    return outcome.ok ? "" : outcome.reason;
  }

  it("proposes a create in the form's own workspace", async () => {
    const outcome = await propose({
      steps: [create("wsp_form")],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(outcome.ok).toBe(true);
  });

  it("proposes a create in the shared question library", async () => {
    const outcome = await propose({
      steps: [create("wsp_library")],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(outcome.ok).toBe(true);
  });

  it("refuses a create anywhere else, naming no workspace", async () => {
    const outcome = await propose({
      steps: [create("wsp_other")],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(outcome.ok).toBe(false);
    expect(refusal(outcome)).toContain("another workspace");
    expect(refusal(outcome)).not.toContain("wsp_other");
    expect(refusal(outcome)).not.toContain("wsp_form");
  });

  it("refuses a save and a new version of a question another workspace owns", async () => {
    const save = await propose({
      steps: [
        { kind: "question.saveDraft", args: { questionId: "q_other", version: 1, definition } },
      ],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(save.ok).toBe(false);
    expect(refusal(save)).toContain("another workspace");
    expect(refusal(save)).not.toContain("wsp_other");
    const version = await propose({
      steps: [{ kind: "question.newVersion", args: { questionId: "q_other" } }],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(version.ok).toBe(false);
    expect(refusal(version)).toContain("another workspace");
  });

  it("proposes a save and a new version of the form's own workspace's question", async () => {
    const save = await propose({
      steps: [
        { kind: "question.saveDraft", args: { questionId: "q_own", version: 1, definition } },
      ],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(save.ok).toBe(true);
    const version = await propose({
      steps: [{ kind: "question.newVersion", args: { questionId: "q_own" } }],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(version.ok).toBe(true);
  });

  it("refuses a workspace that does not resolve in the same words as one that does", async () => {
    const other = await propose({
      steps: [create("wsp_other")],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    const absent = await propose({
      steps: [create("wsp_absent")],
      formWorkspaceId: "wsp_form",
      questionWorkspace,
    });
    expect(absent.ok).toBe(false);
    expect(refusal(absent)).not.toContain("wsp_absent");
    expect(refusal(absent)).toBe(refusal(other));
  });

  it("leaves a questionId that resolves to nothing to the reachability check", async () => {
    const outcome = await propose({
      steps: [{ kind: "question.newVersion", args: { questionId: "q_absent" } }],
      formWorkspaceId: "wsp_form",
      questionWorkspace: () => Promise.resolve(undefined),
    });
    expect(outcome.ok).toBe(true);
  });

  it("asks nothing where no form names a workspace", async () => {
    const outcome = await propose({
      steps: [create("wsp_other")],
      screen: "/questions",
      questionWorkspace,
    });
    expect(outcome.ok).toBe(true);
  });
});

describe("buildProposal: a hand-off step finishes on the screen itself", () => {
  const RESPONSES: HeldGrant = {
    roles: ["responses.viewer", "responses.eraser"],
    environments: ["test", "prod"],
  };
  const exportStep: ProposedStep = {
    kind: "response.export",
    args: { formId: "frm_a", format: "csv", shape: "long" },
  };
  const unflag: ProposedStep = {
    kind: "response.unflag",
    args: { formId: "frm_a", sessionId: "ses_a" },
  };

  it("refuses a plan whose hand-off is not its last step, and says which step it is", async () => {
    const outcome = await propose({
      steps: [exportStep, unflag],
      grants: [RESPONSES],
      screen: "/operations/forms/[formId]/responses",
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("Step 1");
    expect(outcome.reason).toContain("the last step of a plan");
  });

  it("accepts the same two steps with the hand-off last", async () => {
    const outcome = await propose({
      steps: [unflag, exportStep],
      grants: [RESPONSES],
      screen: "/operations/forms/[formId]/responses",
    });
    expect(outcome.ok).toBe(true);
  });
});

describe("buildProposal: a card that says another has to follow it", () => {
  it("carries the assistant's own declaration onto the proposal", async () => {
    const outcome = await propose({ steps: [publish], thenAnother: true });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.thenAnother).toBe(true);
  });

  it("leaves it off a plan that promised nothing, so no turn follows the Confirm", async () => {
    const outcome = await propose({ steps: [publish] });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.thenAnother).toBeUndefined();
  });

  it("leaves it off when the assistant sent it false rather than omitting it", async () => {
    const outcome = await propose({ steps: [publish], thenAnother: false });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.thenAnother).toBeUndefined();
  });
});

describe("buildProposal: the plan's own title", () => {
  it("carries the outcome line the assistant wrote onto the proposal", async () => {
    const outcome = await propose({
      steps: [publish],
      title: "Ask about allergies, then publish to test",
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.title).toBe("Ask about allergies, then publish to test");
  });

  it("leaves the title off a plan that named none, so the card titles itself", async () => {
    const outcome = await propose({ steps: [publish] });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.title).toBeUndefined();
  });

  it("refuses the plan outright when its title names an id", async () => {
    const outcome = await propose({ steps: [publish], title: "Publish frm_a to test" });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain("frm_a");
    expect(outcome.reason).toContain("never by an id");
  });
});
