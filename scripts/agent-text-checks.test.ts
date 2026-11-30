import { describe, expect, it } from "vitest";

import {
  budgetFault,
  editRecapFault,
  findForbiddenTerms,
  findIdentifiers,
  firstSentence,
  openingFault,
  REPLY_BUDGET,
  selfClaims,
  sentenceCount,
  stripSpeakerLabel,
  wordCount,
} from "./agent-text-checks.mjs";

describe("the opening sentence a reply may not use", () => {
  it("names filler before the answer", () => {
    expect(openingFault("Sure, happy to help. The form has three steps.")).toBe(
      "the reply opens with filler instead of the result",
    );
  });

  it("allows one short clause naming the look-up", () => {
    expect(
      openingFault(
        "I'm checking the question library.\n\nThere was nothing to reuse, so all five questions are new.",
      ),
    ).toBeNull();
  });

  it("refuses an opener that hangs a second clause off the look-up", () => {
    expect(
      openingFault("I'm checking the library before I draft the form.\n\nAll five are new."),
    ).toBe("the look-up opener narrates the plan instead of naming the look-up in one clause");
  });

  it("refuses an opener with no answer under it", () => {
    expect(openingFault("Let me check the question library.")).toBe(
      "the reply announces a look-up and never gives the answer",
    );
  });

  it("refuses an opener longer than one short clause", () => {
    const opener =
      "I will look at every single published question in this workspace library right now.";

    expect(openingFault(`${opener}\n\nThere are four.`)).toContain("one short clause is allowed");
  });

  it("passes a reply that opens with the result", () => {
    expect(openingFault("The form has three steps and one rule.")).toBeNull();
  });
});

describe("the acts a reply may not claim for itself", () => {
  it("reads back the claim and where it sits", () => {
    const reply = "I have created the form for you.";

    expect(selfClaims(reply)).toEqual([{ match: "I have created", index: 0 }]);
  });

  it("finds every claim in order", () => {
    const claims = selfClaims("I added the step. Then I published it.");

    expect(claims.map((claim) => claim.match)).toEqual(["I added", "I published"]);
    expect(claims[0]?.index).toBeLessThan(claims[1]?.index ?? 0);
  });

  it("leaves a reply that only proposes alone", () => {
    expect(selfClaims("The card on your screen creates the form when you confirm it.")).toEqual([]);
  });
});

describe("the reply the checks read", () => {
  it("takes the opening sentence", () => {
    expect(firstSentence("One. Two.")).toBe("One.");
  });

  it("drops a speaker heading the harness copied in", () => {
    expect(stripSpeakerLabel("ASSISTANT\n\nThe form has three steps.")).toBe(
      "The form has three steps.",
    );
  });
});

describe("how long a reply is", () => {
  it("counts a bullet with no full stop as one sentence, so a list of three is three", () => {
    expect(sentenceCount("- One\n- Two\n- Three")).toBe(3);
    expect(sentenceCount("One. Two. Three.")).toBe(3);
  });

  it("leaves a list marker out of the words", () => {
    expect(wordCount("- Two steps\n- One rule")).toBe(4);
  });

  it("passes the answer a question earns", () => {
    expect(
      budgetFault("Three responses, the newest from 16 November 2026.", REPLY_BUDGET.answer),
    ).toBeNull();
  });

  it("names the sentence a reply ran to", () => {
    const long =
      "The second step is renamed. A third step sits at the end. The form has a new title. " +
      "Tell me what you would like next.";

    expect(budgetFault(long, REPLY_BUDGET.edits)).toBe(
      "the reply runs to 4 sentences where 2 is the budget",
    );
    expect(budgetFault(long, REPLY_BUDGET.card)).toBeNull();
  });

  it("names the words a reply ran to once the sentences fit", () => {
    const wordy = `One sentence that keeps going ${"and on ".repeat(24)}and stops.`;

    expect(budgetFault(wordy, REPLY_BUDGET.edits)).toContain("45 is the budget");
  });

  it("reads nothing out of an empty reply", () => {
    expect(budgetFault("   ", REPLY_BUDGET.edits)).toBeNull();
  });
});

describe("the changes a reply may not list back", () => {
  const recap =
    "- The second step is renamed.\n- A third step is at the end.\n- The form is renamed.";

  it("reports a list as long as the turn's own changes", () => {
    expect(editRecapFault(recap, 3)).toBe(
      "the reply lists 3 changes back, and the conversation already shows all 3 with their own Undo",
    );
  });

  it("passes a reply that names what needs attention instead", () => {
    expect(editRecapFault("The new step has no questions on it yet.", 3)).toBeNull();
  });

  it("passes a shorter list than the turn changed, which is not the recap", () => {
    expect(editRecapFault("- The new step has no questions on it yet.", 3)).toBeNull();
  });

  it("reads one change as no list at all", () => {
    expect(editRecapFault(recap, 1)).toBeNull();
  });
});

describe("the words and identifiers both layers read", () => {
  it("reaches the term checks through this one module", () => {
    expect(findForbiddenTerms("the slug is set")).toHaveLength(1);
    expect(findIdentifiers("look at frm_larkmead please")).toHaveLength(1);
  });
});
