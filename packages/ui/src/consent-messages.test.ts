import { describe, expect, it } from "vitest";

import type { A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import {
  authorMessageFor,
  consentQuestions,
  missingRequiredEntries,
  requiredFieldErrors,
  type ErrorSummaryText,
} from "./step-errors.ts";

const TEXT: ErrorSummaryText = {
  missingRequired: "This question needs an answer.",
  missingRequiredNamed: (label) => `${label} needs an answer.`,
  consentRequired: "You must agree to continue.",
  positional: (position, message) => `Question ${String(position)}: ${message}`,
  namedCustom: (label, message) => `${label}: ${message}`,
  inInstance: (instance, message) => `${instance}: ${message}`,
};

function document(authored?: string): A2UIStepDocument {
  return {
    stepId: "stp_terms",
    root: {
      type: "Form",
      children: [
        {
          type: "Consent",
          props: {
            label: "Terms of service",
            name: "q_terms",
            isRequired: true,
            yesLabel: "I agree",
            ...(authored === undefined ? {} : { messages: { requiredTrue: authored } }),
          },
        },
        {
          type: "RadioGroup",
          props: { label: "At fault?", name: "q_at_fault", isRequired: true },
        },
      ],
    },
  } as A2UIStepDocument;
}

const VISIBLE = ["q_terms", "q_at_fault"];

describe("consentQuestions", () => {
  it("names the consent nodes and nothing else", () => {
    expect([...consentQuestions(document())]).toEqual(["q_terms"]);
  });

  it("is empty with no document", () => {
    expect(consentQuestions(null).size).toBe(0);
  });
});

describe("an unticked consent box reads as a posted false does (ADR-36)", () => {
  it("uses the consent wording, in the refusal's own sentence shape", () => {
    const entries = missingRequiredEntries(TEXT, document(), ["q_terms"], VISIBLE);
    expect(entries).toEqual([
      { questionId: "q_terms", message: "Terms of service: You must agree to continue." },
    ]);
  });

  it("matches what a MUST_BE_TRUE refusal produces for the same question", () => {
    const refusal = TEXT.namedCustom("Terms of service", "You must agree to continue.");
    const [missing] = missingRequiredEntries(TEXT, document(), ["q_terms"], VISIBLE);
    expect(missing?.message).toBe(refusal);
  });

  it("leaves an ordinary required question on the required wording", () => {
    const entries = missingRequiredEntries(TEXT, document(), ["q_at_fault"], VISIBLE);
    expect(entries).toEqual([
      { questionId: "q_at_fault", message: "At fault? needs an answer." },
    ]);
  });

  it("prefers the author's requiredTrue message when there is one", () => {
    const entries = missingRequiredEntries(
      TEXT,
      document("Please accept the terms"),
      ["q_terms"],
      VISIBLE,
    );
    expect(entries[0]?.message).toBe("Terms of service: Please accept the terms");
  });
});

describe("the inline field message", () => {
  it("uses the consent wording for a consent question and required for the rest", () => {
    expect(requiredFieldErrors(TEXT, document(), ["q_terms", "q_at_fault"])).toEqual({
      q_terms: "You must agree to continue.",
      q_at_fault: "This question needs an answer.",
    });
  });

  it("uses the author's requiredTrue message when there is one", () => {
    expect(requiredFieldErrors(TEXT, document("Please accept the terms"), ["q_terms"])).toEqual({
      q_terms: "Please accept the terms",
    });
  });
});

describe("requiredTrue is an authorable key", () => {
  it("resolves the message a MUST_BE_TRUE refusal names", () => {
    expect(authorMessageFor({ requiredTrue: "Please accept the terms" }, "requiredTrue")).toBe(
      "Please accept the terms",
    );
  });
});
