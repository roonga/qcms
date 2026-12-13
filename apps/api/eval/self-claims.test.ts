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
});
