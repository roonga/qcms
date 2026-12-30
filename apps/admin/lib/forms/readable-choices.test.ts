import { describe, expect, it } from "vitest";

import { t } from "../i18n/index.ts";
import type { QuestionType } from "../questions/types.ts";
import type { ReadState } from "../read-state.ts";

import { pinnedOptionChoices, pinnedQuestionChoices } from "./readable-choices.ts";
import type { DraftForm, DraftStep, PinnableQuestion } from "./types.ts";

function question(
  questionId: string,
  label: string,
  options: readonly { readonly optionId: string; readonly label: string }[] = [],
  type: QuestionType = options.length === 0 ? "shortText" : "singleChoice",
): PinnableQuestion {
  return {
    questionId,
    slug: questionId,
    label: { en: `${label} (latest)` },
    type,
    versions: [
      {
        version: 1,
        status: "published",
        definition: {
          questionId,
          type,
          label: label === "" ? {} : { en: label },
          ...(options.length === 0
            ? {}
            : {
                options: options.map((option) => ({
                  optionId: option.optionId,
                  label: option.label === "" ? {} : { en: option.label },
                })),
              }),
        },
      },
    ],
  };
}

function step(stepId: string, title: string, questionIds: readonly string[]): DraftStep {
  return {
    stepId,
    title: title === "" ? {} : { en: title },
    items: questionIds.map((questionId) => ({ questionId, version: 1 })),
  };
}

function form(steps: readonly DraftStep[]): DraftForm {
  return { formId: "frm_test", defaultLocale: "en", title: { en: "Test" }, steps, rules: [] };
}

function read(questions: readonly PinnableQuestion[]): ReadState<readonly PinnableQuestion[]> {
  return { ok: true, data: questions };
}

describe("pinnedOptionChoices", () => {
  it("names each option by the pinned version's label and keeps the stored ID as the value", () => {
    const cover = question("q_cover", "Cover", [
      { optionId: "opt_full", label: "Full cover" },
      { optionId: "opt_basic", label: "Basic cover" },
    ]);
    expect(pinnedOptionChoices(cover, 1, "en")).toEqual([
      { value: "opt_full", label: "Full cover" },
      { value: "opt_basic", label: "Basic cover" },
    ]);
  });

  it("keeps the ID of an option with no label, and numbers options that share a label", () => {
    const repeated = question("q_repeated", "Repeated", [
      { optionId: "opt_a", label: "Yes" },
      { optionId: "opt_b", label: "" },
      { optionId: "opt_c", label: "Yes" },
    ]);
    expect(pinnedOptionChoices(repeated, 1, "en")).toEqual([
      { value: "opt_a", label: t("forms.operand.optionAt", { option: "Yes", position: 1 }) },
      { value: "opt_b", label: "opt_b" },
      { value: "opt_c", label: t("forms.operand.optionAt", { option: "Yes", position: 3 }) },
    ]);
  });

  it("offers nothing for a version the library does not hold", () => {
    expect(pinnedOptionChoices(question("q_cover", "Cover", []), 2, "en")).toEqual([]);
    expect(pinnedOptionChoices(undefined, 1, "en")).toEqual([]);
  });
});

describe("pinnedQuestionChoices", () => {
  it("names questions by the pinned version's wording, in document order", () => {
    const draft = form([step("stp_a", "About you", ["q_name", "q_age"])]);
    const library = read([question("q_name", "Your name"), question("q_age", "Your age")]);
    expect(pinnedQuestionChoices(draft, library)).toEqual([
      { value: "q_name", label: "Your name" },
      { value: "q_age", label: "Your age" },
    ]);
  });

  it("adds the step title to wording that repeats across steps", () => {
    const draft = form([
      step("stp_home", "Home address", ["q_home"]),
      step("stp_work", "Work address", ["q_work"]),
      step("stp_more", "More", ["q_other"]),
    ]);
    const library = read([
      question("q_home", "Postcode"),
      question("q_work", "Postcode"),
      question("q_other", "Notes"),
    ]);
    expect(pinnedQuestionChoices(draft, library)).toEqual([
      {
        value: "q_home",
        label: t("forms.rule.questionInStep", { question: "Postcode", step: "Home address" }),
      },
      {
        value: "q_work",
        label: t("forms.rule.questionInStep", { question: "Postcode", step: "Work address" }),
      },
      { value: "q_other", label: "Notes" },
    ]);
  });

  it("numbers the step and question where the step title does not tell repeats apart", () => {
    const draft = form([
      step("stp_one", "Contact", ["q_first", "q_second"]),
      step("stp_two", "", ["q_third"]),
    ]);
    const library = read([
      question("q_first", "Email"),
      question("q_second", "Email"),
      question("q_third", "Email"),
    ]);
    expect(pinnedQuestionChoices(draft, library)).toEqual([
      {
        value: "q_first",
        label: t("forms.rule.questionAt", { question: "Email", step: 1, position: 1 }),
      },
      {
        value: "q_second",
        label: t("forms.rule.questionAt", { question: "Email", step: 1, position: 2 }),
      },
      {
        value: "q_third",
        label: t("forms.rule.questionAt", { question: "Email", step: 2, position: 1 }),
      },
    ]);
  });

  it("falls back to the question ID only when no wording could be read", () => {
    const draft = form([step("stp_a", "About you", ["q_name"])]);
    expect(pinnedQuestionChoices(draft, { ok: false })).toEqual([
      { value: "q_name", label: "q_name" },
    ]);
    expect(pinnedQuestionChoices(draft, read([question("q_name", "")]))).toEqual([
      { value: "q_name", label: "q_name" },
    ]);
  });
});
