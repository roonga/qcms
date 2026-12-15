import { describe, expect, it } from "vitest";

import type { AgentPlanStep, AgentProposal } from "../forms/assist-stream.ts";

import { cappedKeptCards, keepsCard } from "./kept-cards.ts";
import { CONVERSATION_TURN_CAP } from "./conversation-state.ts";
import {
  cancelCard,
  expireCard,
  initialCard,
  settleStep,
  startRun,
  type AgentCardView,
} from "./plan-state.ts";

const NOW = "2026-07-20T00:01:00.000Z";

const MINT: AgentPlanStep = {
  kind: "link.mint",
  screen: "/operations/forms/[formId]/links",
  args: { formId: "frm_a", count: 1 },
  environment: "test",
  handOff: false,
  local: false,
  card: { titleKey: "agent.card.link.mint.title", consequenceKeys: [] },
  resultAllowlist: ["count"],
};

const PROPOSAL: AgentProposal = {
  proposalId: "prp_a",
  token: "tok",
  steps: [MINT],
  proposedAt: "2026-07-20T00:00:00.000Z",
  expiresAt: "2026-07-20T00:10:00.000Z",
  formId: "frm_a",
  currentEnvironment: "test",
};

function settled(outcome: "done" | "failed", reveal?: string): AgentCardView {
  return settleStep(
    startRun(initialCard(PROPOSAL)),
    0,
    MINT,
    { outcome, ...(reveal === undefined ? {} : { revealed: reveal }) },
    NOW,
  );
}

function entries(count: number, reveal?: readonly number[]): readonly { card: AgentCardView }[] {
  return Array.from({ length: count }, (_unused, index) => ({
    card: reveal?.includes(index) === true ? settled("done", "whsec_a") : settled("done"),
  }));
}

describe("which cards the conversation keeps", () => {
  it("keeps every card the person confirmed, however its run ended", () => {
    expect(keepsCard(settled("done"))).toBe(true);
    expect(keepsCard(settled("failed"))).toBe(true);
  });

  it("keeps nothing nobody confirmed", () => {
    expect(keepsCard(initialCard(PROPOSAL))).toBe(false);
    expect(keepsCard(cancelCard(initialCard(PROPOSAL), NOW))).toBe(false);
    expect(keepsCard(expireCard(initialCard(PROPOSAL)))).toBe(false);
  });

  it("keeps a card whose run is still going, with the steps it has recorded so far", () => {
    const running = startRun(initialCard(PROPOSAL));
    expect(keepsCard(running)).toBe(true);
    const revealed: AgentCardView = { ...settled("done", "whsec_a"), state: "running" };
    expect(keepsCard(revealed)).toBe(true);
  });
});

describe("how many kept cards the conversation holds", () => {
  it("holds everything up to the conversation's own cap", () => {
    const full = entries(CONVERSATION_TURN_CAP);
    expect(cappedKeptCards(full)).toHaveLength(CONVERSATION_TURN_CAP);
  });

  it("drops the oldest once there are more than the cap", () => {
    const over = entries(CONVERSATION_TURN_CAP + 2);
    const held = cappedKeptCards(over);
    expect(held).toHaveLength(CONVERSATION_TURN_CAP);
    expect(held[0]).toBe(over[2]);
  });

  it("drops no card still holding a reveal, whatever the cap says", () => {
    const over = entries(CONVERSATION_TURN_CAP + 2, [0]);
    const held = cappedKeptCards(over);
    expect(held).toHaveLength(CONVERSATION_TURN_CAP);
    expect(held[0]).toBe(over[0]);
    expect(held[1]).toBe(over[3]);
  });
});
