import { describe, expect, it } from "vitest";

import { t } from "../i18n/index.ts";

import {
  blockerCount,
  publishBlockers,
  questionHref,
  unpublishedPins,
} from "./publish-blockers.ts";
import type { DraftForm, FormIssue, PinnableQuestion } from "./types.ts";

const DRAFT: DraftForm = {
  formId: "frm_eoi",
  defaultLocale: "en",
  title: { en: "Expression of interest" },
  steps: [
    {
      stepId: "step-1",
      title: { en: "About you" },
      items: [
        { questionId: "q_eoi_email", version: 1 },
        { questionId: "q_eoi_days", version: 2 },
      ],
    },
  ],
  rules: [],
};

const LIBRARY: readonly PinnableQuestion[] = [
  {
    questionId: "q_eoi_email",
    slug: "eoi-email",
    label: { en: "Email address" },
    type: "shortText",
    versions: [],
  },
];

function unpublished(question: string, version?: number): FormIssue {
  return {
    code: "UNPUBLISHED_QUESTION_PIN",
    message: "this pin names an unpublished version",
    path: version === undefined ? { question } : { question, version },
  };
}

describe("unpublishedPins", () => {
  it("names each unpublished pin once, at the version the kernel refused", () => {
    expect(
      unpublishedPins([unpublished("q_eoi_email", 1), unpublished("q_eoi_email", 1)], DRAFT),
    ).toEqual([{ questionId: "q_eoi_email", version: 1 }]);
  });

  it("reads the version from the draft's own pin when the issue carries none", () => {
    expect(unpublishedPins([unpublished("q_eoi_days")], DRAFT)).toEqual([
      { questionId: "q_eoi_days", version: 2 },
    ]);
  });

  it("offers nothing for a question the draft does not pin and the issue does not version", () => {
    expect(unpublishedPins([unpublished("q_gone")], DRAFT)).toEqual([]);
  });
});

describe("publishBlockers", () => {
  it("names a question by its label, and by its identifier when the library does not say", () => {
    const blockers = publishBlockers(
      [unpublished("q_eoi_email", 1), unpublished("q_eoi_days", 2)],
      DRAFT,
      LIBRARY,
    );

    expect(blockers.questions).toEqual([
      { questionId: "q_eoi_email", version: 1, label: "Email address" },
      { questionId: "q_eoi_days", version: 2, label: "q_eoi_days" },
    ]);
    expect(blockers.issues).toEqual([]);
    expect(blockerCount(blockers)).toBe(2);
  });

  it("keeps every other refusal as a sentence, placed on its step", () => {
    const blockers = publishBlockers(
      [
        unpublished("q_eoi_email", 1),
        { code: "BLANK_LOCALIZED_TEXT", message: "blank", path: { step: "step-1" } },
        unpublished("q_gone"),
      ],
      DRAFT,
      LIBRARY,
    );

    expect(blockers.questions.map((question) => question.questionId)).toEqual(["q_eoi_email"]);
    expect(blockers.issues.map((issue) => [issue.message, issue.location])).toEqual([
      [t("forms.issue.blankText"), t("forms.issue.onStep", { step: "About you" })],
      [t("forms.issue.unpublishedPin"), ""],
    ]);
    expect(blockerCount(blockers)).toBe(3);
  });

  it("links a question to the version that needs publishing", () => {
    expect(questionHref({ questionId: "q_eoi_email", version: 3 })).toBe(
      "/questions/q_eoi_email?v=3",
    );
  });
});
