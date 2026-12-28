import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { parseQuestionDefinition, validateAnswer } from "@roonga/qcms-core";
import { describe, expect, it } from "vitest";

import type { A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import { answerRejectionMessage, DEFAULT_ANSWER_MESSAGES } from "./answer-messages.ts";
import { firstAnswerRejection, optionLabelIn, refusedAnswerMessage } from "./step-errors.ts";

const CORPUS = join(import.meta.dirname, "../../core/golden/validation/answers");

/** Codes only a malformed post or a server fault produces, which a respondent reads as invalid. */
const GENERIC = new Set([
  "EMPTY_ANSWER_NOT_ALLOWED",
  "INVALID_TEXT_ANSWER",
  "INVALID_BOOLEAN_ANSWER",
  "INVALID_SINGLE_CHOICE_ANSWER",
  "INVALID_MULTI_CHOICE_ANSWER",
  "UNKNOWN_OPTION",
  "TODAY_NOT_SUPPLIED",
]);

interface Scenario {
  readonly definition: unknown;
  readonly value: unknown;
  readonly today?: string;
}

const scenarios = readdirSync(CORPUS)
  .filter((file) => file.endsWith(".json"))
  .map((file) => ({
    file,
    scenario: JSON.parse(readFileSync(join(CORPUS, file), "utf8")) as Scenario,
  }));

describe("the default answer wording, from the kernel's codes and parameters", () => {
  it("reads the validation corpus", () => {
    expect(scenarios.length).toBeGreaterThan(20);
  });

  it.each(scenarios)("words $file as the kernel's own message does", ({ scenario }) => {
    const parsed = parseQuestionDefinition(scenario.definition);
    if (!parsed.ok) throw new Error("corpus definition did not parse");
    const definition = parsed.value;
    const result = validateAnswer(
      definition,
      scenario.value,
      scenario.today === undefined ? undefined : { today: scenario.today },
    );
    if (result.ok) return;
    for (const error of result.error) {
      const option =
        definition.type === "multiChoice" && typeof error.params?.optionId === "string"
          ? definition.options.find((candidate) => candidate.optionId === error.params?.optionId)
          : undefined;
      const label = option === undefined ? undefined : Object.values(option.label)[0];
      const worded = answerRejectionMessage(
        { code: error.code, params: error.params },
        DEFAULT_ANSWER_MESSAGES,
        "en",
        label,
      );
      expect(worded).toBe(
        GENERIC.has(error.code) ? DEFAULT_ANSWER_MESSAGES.invalid : error.message,
      );
    }
  });

  it("falls back to the generic wording when the parameters did not arrive", () => {
    expect(
      answerRejectionMessage({ code: "LENGTH_BELOW_MIN" }, DEFAULT_ANSWER_MESSAGES, "en"),
    ).toBe(DEFAULT_ANSWER_MESSAGES.invalid);
    expect(answerRejectionMessage(undefined, DEFAULT_ANSWER_MESSAGES, "en")).toBe(
      DEFAULT_ANSWER_MESSAGES.invalid,
    );
  });

  it("takes the host's wording and plural forms", () => {
    const polish = {
      ...DEFAULT_ANSWER_MESSAGES,
      tooFewSelected:
        "Wybierz co najmniej {limit, plural, one {{limit} opcję} few {{limit} opcje} many {{limit} opcji} other {{limit} opcji}}",
    };
    const words = [1, 2, 5].map((limit) =>
      answerRejectionMessage({ code: "TOO_FEW_SELECTED", params: { limit } }, polish, "pl"),
    );
    expect(words).toEqual([
      "Wybierz co najmniej 1 opcję",
      "Wybierz co najmniej 2 opcje",
      "Wybierz co najmniej 5 opcji",
    ]);
  });
});

describe("reading a refusal off the API", () => {
  it("keeps the code and parameters, and drops the kernel's prose and anything not a value", () => {
    const rejection = firstAnswerRejection({
      errors: [
        {
          code: "LENGTH_BELOW_MIN",
          constraint: "minLength",
          message: "Answer must be at least 3 characters",
          params: { limit: 3, hostile: { nested: true }, infinite: Infinity },
        },
      ],
    });
    expect(rejection).toEqual({
      code: "LENGTH_BELOW_MIN",
      constraint: "minLength",
      params: { limit: 3 },
    });
  });

  it("names the standalone option as the step shows it", () => {
    const step: A2UIStepDocument = {
      stepId: "stp_extras",
      root: {
        type: "Form",
        children: [
          {
            type: "CheckboxGroup",
            props: { name: "q_extras", label: "Extras", exclusive: { optionId: "opt_none" } },
            children: [
              { type: "Checkbox", props: { value: "opt_roof", label: "Roof rack" } },
              { type: "Checkbox", props: { value: "opt_none", label: "Aucun extra" } },
            ],
          },
        ],
      },
    };
    expect(optionLabelIn(step, "q_extras", "opt_none")).toBe("Aucun extra");
    expect(optionLabelIn(step, "q_other", "opt_none")).toBeUndefined();
    expect(optionLabelIn(null, "q_extras", "opt_none")).toBeUndefined();
    const rejection = { code: "EXCLUSIVE_OPTION_COMBINED", params: { optionId: "opt_none" } };
    expect(refusedAnswerMessage(rejection, DEFAULT_ANSWER_MESSAGES, "en", step, "q_extras")).toBe(
      '"Aucun extra" has to be selected on its own',
    );
    expect(refusedAnswerMessage(rejection, DEFAULT_ANSWER_MESSAGES, "en", null, "q_extras")).toBe(
      "That option has to be selected on its own",
    );
  });
});
