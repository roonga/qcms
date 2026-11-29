import { describe, expect, it } from "vitest";

import { signEditToken, EDIT_TOKEN_PURPOSE, EDIT_TOKEN_VERSION } from "./edit-token.js";
import {
  checkHeldProposal,
  mintHeldProposal,
  Placement,
  type HeldProposal,
} from "./held-proposal.js";
import { HOLD_KEY_INFO, HOLD_TOKEN_PURPOSE, verifyHoldToken } from "./hold-token.js";
import { signProposalToken } from "./proposal-token.js";

const KEY = "hold-token-test-key-hold-token-test";
const AT = new Date("2026-11-29T09:00:00.000Z");
const TTL = 12 * 60 * 60 * 1000;
const EXPECTED = { sub: "usr_a", sid: "ses_a", formId: "frm_a", now: AT } as const;

function definition(questionId: string, label: string) {
  return { questionId, type: "shortText", label: { en: label }, constraints: {} };
}

const STEPS = [
  {
    kind: "question.create" as const,
    args: { slug: "first-name", definition: definition("q_first", "First name") },
    placement: Placement.parse({ stepId: "stp_one", position: 0 }),
  },
  {
    kind: "question.create" as const,
    args: { slug: "last-name", definition: definition("q_last", "Last name") },
    placement: Placement.parse({ stepId: "stp_one" }),
  },
  {
    kind: "question.newVersion" as const,
    args: { questionId: "q_email" },
    placement: Placement.parse({ repin: true }),
  },
];

function held(): Promise<HeldProposal> {
  return mintHeldProposal(KEY, {
    sub: "usr_a",
    sid: "ses_a",
    formId: "frm_a",
    steps: STEPS,
    issuedAt: AT,
    ttlMs: TTL,
  });
}

describe("the agent hold token", () => {
  it("vouches for the held steps it was minted over", async () => {
    const proposal = await held();
    expect(proposal.holdId).toMatch(/^hld_[a-z0-9]+$/u);
    expect(proposal.steps.map((step) => step.n)).toEqual([0, 1, 2]);
    expect(await checkHeldProposal(KEY, proposal, EXPECTED)).toEqual({
      ok: true,
      steps: proposal.steps,
    });
  });

  it("lives for the session lifetime it is given and no longer", async () => {
    const proposal = await held();
    const verified = await verifyHoldToken(KEY, proposal.token, AT);
    expect(verified.ok && verified.payload.exp - verified.payload.iat).toBe(TTL);
    expect(verified.ok && verified.payload.purpose).toBe(HOLD_TOKEN_PURPOSE);
    const late = new Date(AT.getTime() + TTL + 1);
    expect(await checkHeldProposal(KEY, proposal, { ...EXPECTED, now: late })).toEqual({
      ok: false,
      code: "AGENT_HOLD_EXPIRED",
    });
  });

  it("refuses a tampered token, another key and a truncated one", async () => {
    const proposal = await held();
    const [body, mac] = proposal.token.split(".") as [string, string];
    const flipped = `${body.slice(0, -1)}${body.endsWith("A") ? "B" : "A"}.${mac}`;
    expect(await checkHeldProposal(KEY, { ...proposal, token: flipped }, EXPECTED)).toMatchObject({
      ok: false,
    });
    expect(
      await checkHeldProposal("another-key-another-key-another-k", proposal, EXPECTED),
    ).toEqual({ ok: false, code: "AGENT_HOLD_SIGNATURE" });
    expect(await checkHeldProposal(KEY, { ...proposal, token: body }, EXPECTED)).toEqual({
      ok: false,
      code: "AGENT_HOLD_MALFORMED",
    });
  });

  it("is refused for another user and another form", async () => {
    const proposal = await held();
    expect(await checkHeldProposal(KEY, proposal, { ...EXPECTED, sub: "usr_b" })).toEqual({
      ok: false,
      code: "AGENT_HOLD_SUBJECT",
    });
    expect(await checkHeldProposal(KEY, proposal, { ...EXPECTED, formId: "frm_b" })).toEqual({
      ok: false,
      code: "AGENT_HOLD_FORM",
    });
  });

  it("is read in the admin session it was made in and no other", async () => {
    const proposal = await mintHeldProposal(KEY, {
      sub: "usr_a",
      sid: "ses_a",
      formId: "frm_a",
      steps: STEPS,
      issuedAt: AT,
      ttlMs: TTL,
    });
    expect((await checkHeldProposal(KEY, proposal, { ...EXPECTED, sid: "ses_a" })).ok).toBe(true);
    expect(await checkHeldProposal(KEY, proposal, { ...EXPECTED, sid: "ses_b" })).toEqual({
      ok: false,
      code: "AGENT_HOLD_SUBJECT",
    });
    expect(await checkHeldProposal(KEY, proposal, { ...EXPECTED, sid: undefined })).toEqual({
      ok: false,
      code: "AGENT_HOLD_SUBJECT",
    });
  });

  it("refuses a changed definition, a changed placement and another hold's id", async () => {
    const proposal = await held();
    const [first, ...rest] = proposal.steps;
    if (first === undefined) throw new Error("no step");
    const reworded = {
      ...first,
      args: { ...first.args, definition: definition("q_first", "Given name") },
    };
    expect(
      await checkHeldProposal(KEY, { ...proposal, steps: [reworded, ...rest] }, EXPECTED),
    ).toEqual({ ok: false, code: "AGENT_HOLD_MISMATCH" });
    const moved = { ...first, placement: Placement.parse({ stepId: "stp_two" }) };
    expect(
      await checkHeldProposal(KEY, { ...proposal, steps: [moved, ...rest] }, EXPECTED),
    ).toEqual({ ok: false, code: "AGENT_HOLD_MISMATCH" });
    const other = await held();
    expect(await checkHeldProposal(KEY, { ...proposal, holdId: other.holdId }, EXPECTED)).toEqual({
      ok: false,
      code: "AGENT_HOLD_MISMATCH",
    });
  });

  it("refuses a reordered, repeated or added step, and admits a discarded one", async () => {
    const proposal = await held();
    const [a, b, c] = proposal.steps as [
      HeldProposal["steps"][number],
      HeldProposal["steps"][number],
      HeldProposal["steps"][number],
    ];
    expect(await checkHeldProposal(KEY, { ...proposal, steps: [b, a, c] }, EXPECTED)).toEqual({
      ok: false,
      code: "AGENT_HOLD_MISMATCH",
    });
    expect(await checkHeldProposal(KEY, { ...proposal, steps: [a, a, c] }, EXPECTED)).toEqual({
      ok: false,
      code: "AGENT_HOLD_MISMATCH",
    });
    expect(
      await checkHeldProposal(KEY, { ...proposal, steps: [a, b, c, { ...c, n: 3 }] }, EXPECTED),
    ).toEqual({ ok: false, code: "AGENT_HOLD_MISMATCH" });
    expect(await checkHeldProposal(KEY, { ...proposal, steps: [a, c] }, EXPECTED)).toEqual({
      ok: true,
      steps: [a, c],
    });
  });

  it("verifies as no other purpose's token, and none of theirs verifies as one", async () => {
    const proposal = await held();
    const proposalToken = await signProposalToken(KEY, {
      sub: "usr_a",
      pid: "prp_a",
      steps: [{ kind: "question.create", argsDigest: "A".repeat(43), environment: "test" }],
      formId: "frm_a",
      issuedAt: AT,
    });
    const editToken = await signEditToken(KEY, {
      v: EDIT_TOKEN_VERSION,
      purpose: EDIT_TOKEN_PURPOSE,
      act: "edit",
      sub: "usr_a",
      formId: "frm_a",
      tid: "edt_abcdefgh",
      n: 0,
      base: 0,
      op: "question",
      rev: 1,
      post: "A".repeat(43),
      iat: AT.getTime(),
      exp: AT.getTime() + 1000,
    });
    for (const foreign of [proposalToken, editToken]) {
      expect(await verifyHoldToken(KEY, foreign, AT)).toEqual({
        ok: false,
        code: "AGENT_HOLD_SIGNATURE",
      });
    }
    expect(HOLD_KEY_INFO).toBe("qcms/agent-hold/v1");
    const { verifyProposalToken } = await import("./proposal-token.js");
    expect(await verifyProposalToken(KEY, proposal.token)).toEqual({
      ok: false,
      code: "AGENT_PROPOSAL_SIGNATURE",
    });
  });
});
