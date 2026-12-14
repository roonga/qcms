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

  it("leaves a spaced hyphen standing as punctuation out of the words", () => {
    expect(wordCount("Two steps - About you and How we reach you")).toBe(9);
  });

  it("reads an abbreviation as part of its sentence, not as the end of one", () => {
    expect(sentenceCount("Add a date question, e.g. a date of birth, to the first step.")).toBe(1);
    expect(sentenceCount("Three steps, i.e. one more than before. Nothing else changed.")).toBe(2);
  });

  it("counts a hard-wrapped paragraph by its sentences rather than its lines", () => {
    const wrapped =
      "Nothing is left to fix before a publish.\nTell me which questions\nbelong there.";

    expect(sentenceCount(wrapped)).toBe(2);
    expect(budgetFault(wrapped, REPLY_BUDGET.edits)).toBeNull();
  });

  it("counts a stop that closes a quotation", () => {
    expect(sentenceCount('The step is titled "About you." The next one is not.')).toBe(2);
  });

  it("reads a quoted example question as part of the sentence showing it", () => {
    const example =
      'The last step has no question. For example, "Is there anything else we should ' +
      'know?" Tell me which to pin.';

    expect(sentenceCount('Something like "Is there anything else?" Would that do?')).toBe(1);
    expect(sentenceCount(example)).toBe(2);
    expect(budgetFault(example, REPLY_BUDGET.edits)).toBeNull();
  });

  it("masks a quoted span's own stops, keeping the one against its closing quote", () => {
    expect(sentenceCount('He asked "Why?" Then he left.')).toBe(1);
    expect(sentenceCount('The step is titled "About you." The next one is not.')).toBe(2);
  });

  it("masks nothing where nothing closes the quote, so no reply hides behind one mark", () => {
    const curly =
      "I renamed the ‘About you step. It moves second. The title changed. " +
      "Nothing blocks a publish. You’ll find it there.";

    expect(sentenceCount(curly)).toBe(5);
    expect(budgetFault(curly, REPLY_BUDGET.edits)).toBe(
      "the reply runs to 5 sentences where 2 is the budget",
    );
    expect(sentenceCount('The base text size is 18". Nothing blocks a publish.')).toBe(2);
  });

  it("masks nothing where the span would run past a sentence ending", () => {
    const straight =
      'I renamed "About you to How to reach you. I moved it ahead. I changed the title. ' +
      'Nothing blocks a publish. The title is "Larkmead patient sign-up".';

    expect(sentenceCount(straight)).toBe(5);
    expect(budgetFault(straight, REPLY_BUDGET.edits)).toBe(
      "the reply runs to 5 sentences where 2 is the budget",
    );
    expect(sentenceCount('Add help text like "Enter your name. Use capitals." to that step.')).toBe(
      2,
    );
    expect(sentenceCount('He asked "Why? When?" and left it there.')).toBe(2);
  });

  it("reads a possessive inside a quoted span as an apostrophe, not the span's closer", () => {
    const quoted = "He asked ‘What about the patient’s date of birth?’ Tell me which to pin.";

    expect(sentenceCount(quoted)).toBe(1);
    expect(budgetFault(quoted, REPLY_BUDGET.edits)).toBeNull();
  });

  it.each([
    ["It can't be changed here. Nothing blocks a publish."],
    ["You’ll find it there. Nothing blocks a publish."],
    ["The patient’s name is first. Nothing blocks a publish."],
    ["The patient's name is first. Nothing blocks a publish."],
    ['The base text size is 18". The last step is empty.'],
  ])("reads a mark inside a word as an apostrophe, not a quote: %s", (reply) => {
    expect(sentenceCount(reply)).toBe(2);
    expect(budgetFault(reply, REPLY_BUDGET.edits)).toBeNull();
  });

  it("counts the reply's own stops around a quoted example", () => {
    const three =
      'The last step has no question. "Is there anything else?" is not in the library yet. ' +
      "Tell me which to pin.";

    expect(sentenceCount(three)).toBe(3);
    expect(budgetFault(three, REPLY_BUDGET.edits)).toBe(
      "the reply runs to 3 sentences where 2 is the budget",
    );
  });

  it("counts an ending Markdown emphasis would otherwise hide", () => {
    const emphasised =
      "Nothing blocks a publish. **One thing to check.** *The last step is empty.* " +
      "`x` is fine. _Done._";

    expect(sentenceCount(emphasised)).toBe(5);
    expect(budgetFault(emphasised, REPLY_BUDGET.edits)).toBe(
      "the reply runs to 5 sentences where 2 is the budget",
    );
  });

  it("reads an abbreviated title as part of its sentence, not as the end of one", () => {
    expect(sentenceCount("Dr. Smith's intake question is not published yet.")).toBe(1);
  });

  it("counts a sentence that opens on a curly single quote", () => {
    expect(sentenceCount("He said. ‘Hello.’ Next.")).toBe(3);
  });

  it("counts the stop of a script that does not space its words", () => {
    expect(sentenceCount("二つの手順があります。三つ目はまだありません。")).toBe(2);
    expect(wordCount("二つの手順があります。")).toBe(1);
  });

  it("counts the fullwidth stop, exclamation and question mark of those scripts too", () => {
    expect(sentenceCount("二つの手順があります．三つ目はまだありません．")).toBe(2);
    expect(sentenceCount("手順は二つです！三つ目はまだありません！")).toBe(2);
    expect(sentenceCount("手順は二つですか？三つ目はまだありますか？")).toBe(2);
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

describe("the changes a reply may not report back", () => {
  const listed =
    "- The second step is now titled How to reach you.\n" +
    "- A third step titled Anything else is at the end.\n" +
    "- The form is now titled Larkmead patient sign-up.";

  /** `04-be-concise.md`'s own Do-not example, which fits inside the edit turn's budget. */
  const prose =
    "I've moved the Patient's date of birth question onto the first step, retitled that " +
    "step, and taken the allergies rule off.";

  it("reports a list as long as the turn's own changes", () => {
    expect(editRecapFault(listed, 3)).toBe(
      "the reply reports 3 changes back, and the conversation already shows all 3 with their own Undo",
    );
  });

  it("reports the same recap written as prose, which no list marker gives away", () => {
    expect(editRecapFault(prose, 3)).toContain("reports 3 changes back");
    expect(budgetFault(prose, REPLY_BUDGET.edits)).toBeNull();
  });

  it("passes the refusal and the blocker the reply is asked to name", () => {
    const needed =
      "The branding is held for this workspace, so that colour cannot change here.\n" +
      "- The Patient's date of birth question is not published yet, so the form can't use it.";

    expect(editRecapFault(needed, 2)).toBeNull();
    expect(budgetFault(needed, REPLY_BUDGET.edits)).toBeNull();
  });

  it("passes a list of blockers as long as the turn's changes, naming no change", () => {
    const blockers =
      "- The Patient's date of birth question is not published yet.\n" +
      "- The Reason for the visit question is not published yet either.";

    expect(editRecapFault(blockers, 2)).toBeNull();
  });

  it("counts one change named in two verbs at once as one report", () => {
    expect(editRecapFault("The second step is now retitled.", 2)).toBeNull();
  });

  it("counts two changes crammed into one bullet as two reports", () => {
    expect(
      editRecapFault("- The second step is retitled, and the allergies rule is removed.", 2),
    ).toContain("reports 2 changes back");
  });

  it("reports a change spoken of as the draft's new state, with no verb of its own", () => {
    expect(
      editRecapFault(
        "The second step is now How to reach you, and the form is now Larkmead patient sign-up.",
        2,
      ),
    ).toContain("reports 2 changes back");
  });

  it("reports two changes joined by a word rather than by punctuation", () => {
    expect(
      editRecapFault("The second step is retitled and the allergies rule is removed.", 2),
    ).toContain("reports 2 changes back");
    expect(editRecapFault("The second step is retitled then the rule is removed.", 2)).toContain(
      "reports 2 changes back",
    );
  });

  it("passes a question of its own, which reports nothing", () => {
    expect(
      editRecapFault("Do you want the allergies question on its own step, or beside the rest?", 3),
    ).toBeNull();
  });

  it("reports the present-tense recap, which no past tense gives away", () => {
    const present =
      "The Patient's date of birth question moves onto the first step, that step takes " +
      "the title About you, and the allergies rule comes off.";

    expect(editRecapFault(present, 3)).toContain("reports 3 changes back");
    expect(budgetFault(present, REPLY_BUDGET.edits)).toBeNull();
  });

  it("reports the same recap written in the future tense", () => {
    expect(
      editRecapFault(
        "The Patient's date of birth question will move onto the first step, that step " +
          "will take the title About you, and the allergies rule will come off.",
        3,
      ),
    ).toContain("reports 3 changes back");
  });

  it("reports the perfect and the draft's new state beside it", () => {
    expect(
      editRecapFault(
        "The Patient's date of birth question has been put on the first step, that step " +
          "has been retitled About you, and the allergies rule is gone.",
        3,
      ),
    ).toContain("reports 3 changes back");
  });

  it("passes two refusals, which the participles alone would read as changes", () => {
    expect(
      editRecapFault(
        "The allergies rule cannot be removed here, and the Email question cannot be " +
          "added until it is published.",
        2,
      ),
    ).toBeNull();
  });

  it("passes a question that names the edits it is asking about", () => {
    expect(
      editRecapFault(
        "Should the consent question be placed on the first step, or moved to the last?",
        2,
      ),
    ).toBeNull();
  });

  it("reports a recap that trails a question of its own", () => {
    expect(
      editRecapFault("The second step is retitled, the rule is removed, and shall I publish?", 2),
    ).toContain("reports 2 changes back");
  });

  it("reports a recap in the bare form a future tense puts every verb in", () => {
    expect(
      editRecapFault(
        "The second step will go to the end, the title will go on the first step and the " +
          "rule will go.",
        3,
      ),
    ).toContain("reports 3 changes back");
  });

  it("reports a recap that follows a question, as well as one that trails it", () => {
    expect(
      editRecapFault(
        "Which step should hold consent? The date of birth question moves onto the first " +
          "step, that step takes the title About you, and the allergies rule comes off.",
        3,
      ),
    ).toContain("reports 3 changes back");
  });

  it.each([
    "I left the brand colour alone: a workspace setting pins it, and the theme replaces any other colour at the save.",
    "A workspace setting pins the brand colour, so that edit goes no further.",
    "The font size is set by the workspace, and the brand colour is set by the theme.",
    "No rule was removed: the allergies rule is the only thing that moves people to the last step.",
  ])("passes the refusal a two-edit turn is asked for: %s", (reply) => {
    expect(editRecapFault(reply, 2)).toBeNull();
  });

  it("reports a change named in a synonym of the verb list", () => {
    expect(
      editRecapFault(
        "The consent question is shifted to the first step, and that step now sits second.",
        2,
      ),
    ).toContain("reports 2 changes back");
    expect(
      editRecapFault(
        "The consent question relocates to the first step, and the rule is relocated too.",
        2,
      ),
    ).toContain("reports 2 changes back");
  });

  it("passes a participle used as an adjective, which names a thing and not a change", () => {
    expect(
      editRecapFault("The added question needs a type, and the removed rule needs a reason.", 2),
    ).toBeNull();
  });

  it("reads a change reported after a quantifier that floats behind its subject", () => {
    expect(
      editRecapFault(
        "The two questions both moved to step one, and the rule now sits against the first.",
        2,
      ),
    ).toContain("reports 2 changes back");
  });

  it("reads a change whose subject is the pronoun that", () => {
    expect(
      editRecapFault("That renamed the step, and that reordered the two after it.", 2),
    ).toContain("reports 2 changes back");
  });

  it("reads one change as nothing to enumerate", () => {
    expect(editRecapFault(listed, 1)).toBeNull();
    expect(editRecapFault(prose, 1)).toBeNull();
  });
});

describe("the words and identifiers both layers read", () => {
  it("reaches the term checks through this one module", () => {
    expect(findForbiddenTerms("the slug is set")).toHaveLength(1);
    expect(findIdentifiers("look at frm_larkmead please")).toHaveLength(1);
  });
});
