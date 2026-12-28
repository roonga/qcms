import { describe, expect, it } from "vitest";

import { t } from "../i18n/index.ts";
import { labelledAnswerText } from "./answers.ts";
import { answerFormatsForPins, type AnswerFormat } from "./labels.ts";
import type { QuestionDetail } from "../questions/types.ts";

function detail(questionId: string, definition: Record<string, unknown>): QuestionDetail {
  return {
    questionId,
    slug: questionId,
    createdAt: "2026-01-01T00:00:00.000Z",
    today: "2026-01-01",
    versions: [
      {
        version: 1,
        status: "published",
        definition: { questionId, label: { en: "Old" }, ...definition },
      },
      {
        version: 2,
        status: "published",
        definition: { questionId, label: { en: "New" }, ...definition, yesLabel: { en: "Later" } },
      },
    ],
  } as unknown as QuestionDetail;
}

const DETAILS = [
  detail("q_conditions", {
    type: "multiChoice",
    options: [
      { optionId: "opt_diabetes", label: { en: "Diabetes" } },
      { optionId: "opt_none", label: { en: "None of these" } },
    ],
  }),
  detail("q_smoker", { type: "boolean", yesLabel: { en: "I smoke" }, noLabel: { en: "I do not" } }),
  detail("q_plain", { type: "boolean" }),
  detail("q_birth", { type: "date" }),
];

const FORMATS = answerFormatsForPins(
  [
    { questionId: "q_conditions", version: 1 },
    { questionId: "q_smoker", version: 1 },
    { questionId: "q_plain", version: 1 },
    { questionId: "q_birth", version: 1 },
  ],
  DETAILS,
);

const format = (questionId: string): AnswerFormat | undefined => FORMATS.get(questionId);

describe("an answer read through its pinned version", () => {
  it("shows each option's label with its stored id beside it", () => {
    expect(labelledAnswerText(["opt_diabetes", "opt_none"], format("q_conditions"))).toBe(
      "Diabetes (opt_diabetes); None of these (opt_none)",
    );
  });

  it("keeps an option id the version does not know as the id", () => {
    expect(labelledAnswerText(["opt_gone"], format("q_conditions"))).toBe("opt_gone");
  });

  it("uses the pinned version's yes and no wording, not a later version's", () => {
    expect(labelledAnswerText(true, format("q_smoker"))).toBe("I smoke");
    expect(labelledAnswerText(false, format("q_smoker"))).toBe("I do not");
  });

  it("falls back to the catalog's yes and no", () => {
    expect(labelledAnswerText(true, format("q_plain"))).toBe(
      t("questions.booleanLabel.defaultYes"),
    );
    expect(labelledAnswerText(false, format("q_plain"))).toBe(
      t("questions.booleanLabel.defaultNo"),
    );
  });

  it("writes a date as a day", () => {
    expect(labelledAnswerText("1990-03-15", format("q_birth"), "en-GB")).toBe("15 Mar 1990");
  });

  it("shows the stored value when no pinned version was read", () => {
    expect(labelledAnswerText(true, undefined)).toBe("true");
    expect(labelledAnswerText(["opt_a"], undefined)).toBe("opt_a");
  });
});
