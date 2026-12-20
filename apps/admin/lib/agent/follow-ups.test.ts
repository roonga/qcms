import { describe, expect, it } from "vitest";

import type { AgentPlanStep } from "../forms/assist-stream.ts";

import { followUps } from "./follow-ups.ts";

function step(kind: string, environment = "test"): AgentPlanStep {
  return {
    kind,
    screen: "/forms",
    args: {},
    environment,
    handOff: false,
    local: false,
    card: { titleKey: "agent.card.form.create.title", consequenceKeys: [] },
    resultAllowlist: [],
  };
}

describe("what the assistant offers after a plan has run", () => {
  it("offers nothing after a plan it has no next step for", () => {
    expect(followUps([])).toEqual([]);
    expect(followUps([step("link.mint"), step("response.erase")])).toEqual([]);
  });

  it("offers the change that was asked for once a draft has been started (issue #1579)", () => {
    expect(followUps([step("form.startDraft")])).toEqual(["agent.followUp.makeChange"]);
  });

  it("offers to publish the questions a plan added", () => {
    expect(followUps([step("question.create")])).toEqual(["agent.followUp.publishQuestions"]);
    expect(followUps([step("question.newVersion")])).toEqual(["agent.followUp.publishQuestions"]);
  });

  it("offers a test publish after each way of saving a draft", () => {
    for (const kind of ["form.create", "form.saveDraft", "apply-draft"]) {
      expect(followUps([step(kind)]), kind).toEqual(["agent.followUp.publishToTest"]);
    }
  });

  it("offers the questions and the form together when a plan added questions to a draft", () => {
    expect(followUps([step("question.create"), step("apply-draft")])).toEqual([
      "agent.followUp.publishQuestions",
      "agent.followUp.publishAllToTest",
    ]);
  });

  it("offers a test link and production after a publish outside production", () => {
    for (const kind of ["form.publish", "form.release"]) {
      expect(followUps([step(kind)]), kind).toEqual([
        "agent.followUp.testLink",
        "agent.followUp.publishToProduction",
      ]);
    }
  });

  it("does not offer production once any publish of the plan was to production", () => {
    expect(followUps([step("form.release", "prod")])).toEqual(["agent.followUp.testLink"]);
    expect(followUps([step("form.publish"), step("form.release", "prod")])).toEqual([
      "agent.followUp.testLink",
    ]);
  });

  it("offers the form's test publish once its questions alone were published", () => {
    expect(followUps([step("question.publish"), step("question.publish")])).toEqual([
      "agent.followUp.publishToTest",
    ]);
  });

  it("does not repeat the test publish when the plan that published questions saved or published the form", () => {
    expect(followUps([step("question.publish"), step("form.saveDraft")])).toEqual([
      "agent.followUp.publishToTest",
    ]);
    expect(followUps([step("question.publish"), step("form.publish")])).toEqual([
      "agent.followUp.testLink",
      "agent.followUp.publishToProduction",
    ]);
  });

  it("orders a whole plan's offers from the nearest step to the furthest", () => {
    expect(
      followUps([step("question.create"), step("form.saveDraft"), step("form.publish")]),
    ).toEqual([
      "agent.followUp.publishQuestions",
      "agent.followUp.publishAllToTest",
      "agent.followUp.testLink",
      "agent.followUp.publishToProduction",
    ]);
  });

  it("never offers the same thing twice", () => {
    const offered = followUps([
      step("question.create"),
      step("question.newVersion"),
      step("form.create"),
      step("apply-draft"),
      step("question.publish"),
      step("form.publish"),
      step("form.release"),
    ]);
    expect(new Set(offered).size).toBe(offered.length);
  });
});
