import { describe, expect, it } from "vitest";

import { questionLabelInStep } from "./preview-labels.ts";

const ROOT = {
  type: "Form",
  children: [
    {
      type: "Flex",
      children: [
        { type: "Text", props: { as: "h2" }, children: "How was it?" },
        {
          type: "RadioGroup",
          props: { label: "How would you rate the workshop overall?", name: "q_rating" },
          children: [
            { type: "Radio", props: { value: "1", label: "1 - Poor" } },
            { type: "Radio", props: { value: "5", label: "5 - Excellent" } },
          ],
        },
        { type: "TextField", props: { label: "Your name", name: "ins_p1/q_name" } },
      ],
    },
  ],
};

describe("the question label a compiled step carries", () => {
  it("names the question rather than the first option drawn inside it", () => {
    expect(questionLabelInStep(ROOT, "q_rating")).toBe("How would you rate the workshop overall?");
  });

  it("reads a question inside a repeat instance by its own id", () => {
    expect(questionLabelInStep(ROOT, "q_name")).toBe("Your name");
  });

  it("answers nothing for a question the step does not draw", () => {
    expect(questionLabelInStep(ROOT, "q_missing")).toBeUndefined();
    expect(questionLabelInStep(undefined, "q_rating")).toBeUndefined();
  });
});
