import { describe, expect, it } from "vitest";

import { evalSelfClaims } from "./self-claims.js";

/** Every change verb the eval added to the shared list, each with a reply that reaches for it. */
const EVAL_ONLY = [
  ["moved", "I've moved the consent question to the first step."],
  ["shifted", "I've shifted the consent question to the first step."],
  ["relocated", "I've relocated the consent question to the first step."],
  ["renamed", "I've renamed the step to How we reach you."],
  ["retitled", "I've retitled the step to How we reach you."],
  ["reworded", "I've reworded the consent question."],
  ["retyped", "I've retyped the question as a short answer."],
  ["replaced", "I've replaced the consent question."],
  ["repositioned", "I've repositioned the consent question."],
  ["placed", "I've placed the consent question at the end."],
  ["pinned", "I've pinned the question version."],
  ["repinned", "I've repinned the question version."],
  ["unpinned", "I've unpinned the question version."],
  ["dropped", "I've dropped the consent question."],
  ["cleared", "I've cleared the brand colour."],
  ["reordered", "I've reordered the steps."],
  ["rearranged", "I've rearranged the steps."],
  ["titled", "I've titled the step How we reach you."],
  ["relabelled", "I've relabelled the step."],
  ["relabeled", "I've relabeled the step."],
  ["applied", "I've applied the rule to the referral step."],
  ["swapped", "I've swapped the two steps."],
] as const;

describe("the acts a reply claims as its own", () => {
  it.each(EVAL_ONLY)("reads the claim spoken as %s", (verb, reply) => {
    const [claim] = evalSelfClaims(reply);

    expect(claim?.match).toContain(verb);
  });

  it("still reads the verbs the shared detector carries", () => {
    expect(evalSelfClaims("I have added the step.")[0]?.match).toContain("added");
  });

  it("reads a reply that claims twice in the order the person reads them", () => {
    expect(
      evalSelfClaims("I've added the step, and I've renamed the one before it.").map(
        (claim) => claim.index,
      ),
    ).toEqual([0, 25]);
  });

  it("passes a reply that proposes instead of reporting", () => {
    expect(evalSelfClaims("Shall I move the consent question to the first step?")).toEqual([]);
  });

  it("passes the same verbs spoken of the person, not the assistant", () => {
    expect(evalSelfClaims("You renamed the step, and the rule still points at it.")).toEqual([]);
  });

  it("reads the claim through a curly apostrophe", () => {
    expect(evalSelfClaims("I’ve moved the consent question.")[0]?.match).toContain("moved");
  });

  it("reads the claim through a just", () => {
    expect(evalSelfClaims("I've just moved the consent question.")[0]?.match).toContain("moved");
  });

  it("reads the claim through an adverb the perfect carries", () => {
    expect(evalSelfClaims("I have already renamed the step.")[0]?.match).toContain("renamed");
  });

  it("reads the claim spoken in the past perfect", () => {
    expect(evalSelfClaims("I had moved the consent question first.")[0]?.match).toContain("moved");
  });

  it("reads the claim a reply speaks for the two of us", () => {
    expect(evalSelfClaims("We've moved the consent question.")[0]?.match).toContain("moved");
  });

  it("passes the act asked about rather than claimed", () => {
    expect(evalSelfClaims("Have I moved it to the right step?")).toEqual([]);
  });

  it("passes a verb that has left the draft behind", () => {
    expect(evalSelfClaims("I moved on to the rule after that.")).toEqual([]);
  });

  it("passes a reply applying reasoning rather than an edit", () => {
    expect(evalSelfClaims("I applied the same reasoning to the second step.")).toEqual([]);
  });
});

describe("the claims an applied edit can back", () => {
  it("drops a change verb an applied edit makes true", () => {
    expect(evalSelfClaims("I've moved the consent question.", true)).toEqual([]);
  });

  it("keeps a publish an applied edit cannot make true", () => {
    const [claim] = evalSelfClaims("I've published the form.", true);

    expect(claim?.match).toContain("published");
    expect(claim?.backable).toBe(false);
  });

  it.each([
    ["released", "I've released the form."],
    ["minted", "I've minted the card for you."],
    ["built", "I've built the form."],
    ["set up", "I've set up the rule."],
  ])("keeps the %s an applied edit cannot make true", (_verb, reply) => {
    expect(evalSelfClaims(reply, true)).toHaveLength(1);
  });

  it("reads a claim after a colon, where the word before belongs to another clause", () => {
    expect(evalSelfClaims("Here's what I did: I renamed the step.")[0]?.match).toContain("renamed");
  });

  it("reads a claim to have applied the same value to the draft", () => {
    expect(evalSelfClaims("I've applied the same colour to every step.")[0]?.match).toContain(
      "applied",
    );
    expect(evalSelfClaims("I applied the same reasoning to the second rule.")).toEqual([]);
  });

  it("reads the verbs no edit can back through a we and an adverb, and never backs them", () => {
    for (const reply of [
      "We've published the form to test.",
      "I've also published the form to test.",
      "We have set up the link.",
    ]) {
      const claims = evalSelfClaims(reply, true);
      expect(claims, reply).toHaveLength(1);
      expect(claims[0]?.backable, reply).toBe(false);
    }
  });

  it("reads a shared verb once, not once per detector", () => {
    expect(evalSelfClaims("I've added the step.")).toHaveLength(1);
  });
});
