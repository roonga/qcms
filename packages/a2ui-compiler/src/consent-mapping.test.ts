import { parseQuestionDefinition, type QuestionDefinition } from "@roonga/qcms-core";
import { describe, expect, it } from "vitest";

import { CONSENT_NODE_TYPE, questionToNode, type TextResolver } from "./index.js";

const resolve: TextResolver = (text) => text["en" as keyof typeof text] ?? "";
const locale = "en" as Parameters<typeof questionToNode>[2];

function question(raw: Readonly<Record<string, unknown>>): QuestionDefinition {
  const result = parseQuestionDefinition(raw);
  if (!result.ok) {
    throw new Error(`test question did not parse: ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

const CONSENT = question({
  type: "boolean",
  questionId: "q_terms_agreed",
  label: { en: "Terms of service" },
  help: { en: "These terms cover how we use your data and how long we keep it." },
  required: true,
  yesLabel: { en: "I agree to the terms of service" },
  constraints: { requiredTrue: true },
  messages: { requiredTrue: { en: "We need your agreement to continue" } },
});

describe("a boolean carrying requiredTrue compiles to the consent node (ADR-36)", () => {
  it("names the group, describes it and labels the one checkbox", () => {
    expect(questionToNode(CONSENT, resolve, locale)).toEqual({
      type: CONSENT_NODE_TYPE,
      props: {
        label: "Terms of service",
        description: "These terms cover how we use your data and how long we keep it.",
        name: "q_terms_agreed",
        isRequired: true,
        messages: { requiredTrue: "We need your agreement to continue" },
        yesLabel: "I agree to the terms of service",
      },
    });
  });

  it("carries no children: the checkbox is the node's own, not a vendored one", () => {
    expect(questionToNode(CONSENT, resolve, locale).children).toBeUndefined();
  });

  // The admin recompiles an unpublished draft to preview it, so a consent question
  // saved before anyone wrote the agreement still has to render.
  it("still labels the checkbox when the draft has no agreement written yet", () => {
    const node = questionToNode(
      question({
        type: "boolean",
        questionId: "q_terms_agreed",
        label: { en: "Terms of service" },
        required: true,
        constraints: { requiredTrue: true },
      }),
      resolve,
      locale,
    );
    expect(node.type).toBe(CONSENT_NODE_TYPE);
    expect(node.props?.["yesLabel"]).toBe("Yes");
  });

  it("omits the description when the question has no help", () => {
    const node = questionToNode(
      question({
        type: "boolean",
        questionId: "q_terms_agreed",
        label: { en: "Terms of service" },
        required: true,
        yesLabel: { en: "I agree" },
        constraints: { requiredTrue: true },
      }),
      resolve,
      locale,
    );
    expect(node.props).not.toHaveProperty("description");
  });
});

describe("every other boolean keeps its RadioGroup", () => {
  it.each([
    ["no constraints object at all", {}],
    ["required without requiredTrue", { required: true }],
    ["both authored labels", { yesLabel: { en: "Yep" }, noLabel: { en: "Nope" } }],
  ])("%s", (_label, overrides) => {
    const node = questionToNode(
      question({
        type: "boolean",
        questionId: "q_at_fault",
        label: { en: "At fault?" },
        ...overrides,
      }),
      resolve,
      locale,
    );
    expect(node.type).toBe("RadioGroup");
    expect(node.children).toHaveLength(2);
  });
});
