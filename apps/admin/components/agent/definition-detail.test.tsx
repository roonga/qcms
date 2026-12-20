import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { t } from "@/lib/i18n/en";

import { DefinitionDetail } from "./definition-detail";

const DEFINITION = {
  questionId: "q_privacy_notice",
  type: "singleChoice",
  label: { en: "Our privacy notice" },
  help: { en: "Tick to confirm you have read it." },
  required: true,
  options: [{ optionId: "opt_read_privacy_notice", label: { en: "I have read the notice" } }],
};

function head(): HTMLElement {
  return screen.getByTestId("qcms-acard-definition-head");
}

function body(): HTMLElement | null {
  return screen.getByTestId("qcms-acard-definition").querySelector("dl");
}

describe("a question definition on a card", () => {
  it("names the question and its answers, and shows no id in the open", () => {
    render(<DefinitionDetail definition={DEFINITION} />);
    expect(body()).not.toBeNull();
    expect(body()?.textContent).toContain("I have read the notice");
    expect(body()?.textContent).not.toContain("opt_read_privacy_notice");
    expect(body()?.textContent).not.toContain("q_privacy_notice");
    expect(head().textContent).not.toContain("q_privacy_notice");
  });

  it("puts every option id under the question, beside the label it stands for", () => {
    render(<DefinitionDetail definition={DEFINITION} />);
    const ids = screen.getByTestId("qcms-acard-definition-ids");
    expect(ids.tagName).toBe("P");
    expect(ids.textContent).toBe("I have read the notice opt_read_privacy_notice");
    expect(ids.querySelector("code")?.textContent).toBe("opt_read_privacy_notice");
  });

  it("leaves the question's own id to the step that names it", () => {
    render(<DefinitionDetail definition={DEFINITION} />);
    expect(screen.getByTestId("qcms-acard-definition").textContent).not.toContain(
      "q_privacy_notice",
    );
  });

  it("draws no id line for a question with no options", () => {
    render(<DefinitionDetail definition={{ ...DEFINITION, type: "shortText", options: [] }} />);
    expect(screen.queryByTestId("qcms-acard-definition-ids")).toBeNull();
  });

  it("offers no raw definition to open", () => {
    render(<DefinitionDetail definition={DEFINITION} />);
    const card = screen.getByTestId("qcms-acard-definition");
    expect(card.querySelector("details")).toBeNull();
    expect(card.querySelector("pre")).toBeNull();
  });

  it("keeps a constraint's regular expression out of the card and names it instead", () => {
    render(
      <DefinitionDetail
        definition={{
          ...DEFINITION,
          type: "shortText",
          constraints: { pattern: "^[0-9]{4}$", required: true },
        }}
      />,
    );
    expect(body()?.textContent).toContain(t("forms.assist.definition.patternSet"));
    expect(screen.getByTestId("qcms-acard-definition").textContent).not.toContain("^[0-9]{4}$");
  });

  it("shows the sentence a respondent gets for breaking the format, word for word", () => {
    render(
      <DefinitionDetail
        definition={{
          ...DEFINITION,
          type: "shortText",
          constraints: { pattern: "^[0-9]{4}$" },
          messages: { pattern: { en: "Enter the four digits on your card." } },
        }}
      />,
    );
    expect(body()?.textContent).toContain("Enter the four digits on your card.");
    expect(body()?.textContent?.split(t("forms.assist.definition.patternSet"))).toHaveLength(2);
  });

  it("gives a length limit its number and no line for the message that repeats it", () => {
    render(
      <DefinitionDetail
        definition={{
          ...DEFINITION,
          type: "shortText",
          constraints: { maxLength: 40 },
          messages: { maxLength: { en: "Keep it under 40 characters." } },
        }}
      />,
    );
    expect(body()?.textContent).toContain(`${t("forms.assist.definition.field.maxLength")} 40`);
    expect(body()?.textContent).not.toContain("Keep it under 40 characters.");
    expect(body()?.textContent).not.toContain(t("forms.assist.definition.messages"));
  });

  it("writes one locale's text on its own, with no tag in front of it", () => {
    render(<DefinitionDetail definition={DEFINITION} />);
    expect(head().querySelector(".qcms-acard__qlabel")?.textContent).toBe(
      `${t("forms.assist.definition.label")} Our privacy notice`,
    );
    expect(head().querySelector(".qcms-acard__qhelp")?.textContent).toContain(
      "Tick to confirm you have read it.",
    );
    expect(head().textContent).not.toContain("en:");
  });

  it("heads the question with its type and the required line the way the question screens do", () => {
    render(<DefinitionDetail definition={DEFINITION} />);
    const tags = [...head().querySelectorAll(".qcms-acard__qtags .qcms-tag")].map(
      (tag) => tag.textContent,
    );
    expect(tags).toEqual([
      `${t("forms.assist.definition.type")} ${t("questions.type.singleChoice")}`,
      "An answer is required",
    ]);
    expect(head().textContent).not.toContain("singleChoice");
    expect(head().textContent).not.toContain("true");
  });

  it("says an optional answer in words rather than as a flag", () => {
    render(<DefinitionDetail definition={{ ...DEFINITION, required: false }} />);
    expect(head().textContent).toContain("An answer is optional");
    expect(head().textContent).not.toContain("false");
  });

  it("shows a type the kernel does not name rather than dropping it", () => {
    render(<DefinitionDetail definition={{ ...DEFINITION, type: "somethingNew" }} />);
    expect(head().textContent).toContain("somethingNew");
  });

  it("tells two locales apart by the language's name rather than its tag", () => {
    render(
      <DefinitionDetail
        definition={{ ...DEFINITION, label: { en: "Our privacy notice", fr: "Notre avis" } }}
      />,
    );
    expect(head().textContent).toContain("English: Our privacy notice");
    expect(head().textContent).toContain("French: Notre avis");
  });

  it("draws no head for a definition that names none of its parts", () => {
    render(<DefinitionDetail definition={{ constraints: { min: 1 } }} />);
    expect(screen.queryByTestId("qcms-acard-definition-head")).toBeNull();
  });
});

describe("a question definition in the review dialog", () => {
  const CHECKED = {
    ...DEFINITION,
    type: "shortText",
    options: [],
    constraints: { minLength: 4, maxLength: 4, pattern: "^[0-9]{4}$" },
    messages: {
      minLength: { en: "Too short." },
      maxLength: { en: "Too long." },
      pattern: { en: "Enter the four digits on your card." },
    },
  };

  it("shows the regular expression itself rather than saying one is set", () => {
    render(<DefinitionDetail definition={CHECKED} full />);
    expect(body()?.textContent).toContain(
      `${t("forms.assist.definition.field.pattern")} ^[0-9]{4}$`,
    );
    expect(body()?.textContent).not.toContain(t("forms.assist.definition.patternSet"));
  });

  it("leaves no validation message out, the length ones included", () => {
    render(<DefinitionDetail definition={CHECKED} full />);
    for (const message of ["Too short.", "Too long.", "Enter the four digits on your card."]) {
      expect(body()?.textContent, message).toContain(message);
    }
  });

  it("shows the question's own id, ahead of its options'", () => {
    render(<DefinitionDetail definition={DEFINITION} full />);
    const codes = [...screen.getByTestId("qcms-acard-definition-ids").querySelectorAll("code")].map(
      (code) => code.textContent,
    );
    expect(codes).toEqual(["q_privacy_notice", "opt_read_privacy_notice"]);
    expect(screen.getByTestId("qcms-acard-definition-ids").textContent).toContain(
      `${t("forms.assist.definition.questionId")} q_privacy_notice`,
    );
  });

  it("shows the question's id even when it has no options to list", () => {
    render(<DefinitionDetail definition={CHECKED} full />);
    expect(screen.getByTestId("qcms-acard-definition-ids").textContent).toBe(
      `${t("forms.assist.definition.questionId")} q_privacy_notice`,
    );
  });

  it("keeps the same definition short on the card: no regex, no length messages, no question id", () => {
    render(<DefinitionDetail definition={CHECKED} />);
    const card = screen.getByTestId("qcms-acard-definition");
    expect(card.textContent).toContain(t("forms.assist.definition.patternSet"));
    expect(card.textContent).not.toContain("^[0-9]{4}$");
    expect(card.textContent).not.toContain("Too short.");
    expect(card.textContent).not.toContain("Too long.");
    expect(card.textContent).toContain("Enter the four digits on your card.");
    expect(screen.queryByTestId("qcms-acard-definition-ids")).toBeNull();
  });
});

describe("a date question's limits on a card", () => {
  const DATED = {
    questionId: "q_date_of_birth",
    type: "date",
    label: { en: "Date of birth" },
    required: true,
    constraints: {
      min: "1900-01-01",
      max: { relativeTo: "today", offset: { unit: "years", amount: -18 } },
    },
  };

  it.each([false, true])("reads a limit counted from today as its interval (full %s)", (full) => {
    render(<DefinitionDetail definition={DATED} full={full} />);
    const text = body()?.textContent ?? "";
    expect(text).toContain(
      `${t("forms.assist.definition.field.dateMax")} ${t("questions.panel.constraintBoundBefore", {
        interval: "18 years",
      })}`,
    );
    expect(text).toContain(`${t("forms.assist.definition.field.dateMin")} 1900-01-01`);
  });

  it("reads today with no offset as today", () => {
    render(
      <DefinitionDetail
        definition={{ ...DATED, constraints: { max: { relativeTo: "today" } } }}
        full
      />,
    );
    expect(body()?.textContent).toContain(
      `${t("forms.assist.definition.field.dateMax")} ${t("questions.panel.constraintBoundToday")}`,
    );
  });

  it("shows a field it has no group for whole, its nested numbers included", () => {
    render(
      <DefinitionDetail definition={{ ...DATED, constraints: {}, extra: { a: "x", b: 2 } }} full />,
    );
    expect(body()?.textContent).toContain(JSON.stringify({ a: "x", b: 2 }));
  });
});
