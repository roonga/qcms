import type { A2UIStepDocument } from "@roonga/qcms-ui";
import { describe, expect, it } from "vitest";

import { brandText, documentTitle, stepHeading, stepTitle } from "./page-title";

function doc(children: readonly unknown[]): A2UIStepDocument {
  return { stepId: "stp_1", root: { type: "Column", children } } as unknown as A2UIStepDocument;
}

const h = (as: string, text: string) => ({ type: "Text", props: { as }, children: text });

describe("stepHeading", () => {
  it("reads the step's h2 past an h1 a retained generation put above it", () => {
    expect(stepHeading(doc([h("h1", "Motor quote"), h("h2", "About you")]))).toBe("About you");
  });

  it("falls back to the first h1 when the document has no h2", () => {
    expect(stepHeading(doc([h("h1", "Only heading"), h("h1", "Second")]))).toBe("Only heading");
  });

  it("finds a heading nested in a container and ignores blank and body text", () => {
    const nested = doc([
      h("h2", "  "),
      { type: "Card", children: [{ type: "Text", props: {}, children: "Body" }, h("h2", "Cover")] },
    ]);
    expect(stepHeading(nested)).toBe("Cover");
  });

  it("is undefined without a document or a heading", () => {
    expect(stepHeading(null)).toBeUndefined();
    expect(stepHeading(doc([{ type: "Text", props: {}, children: "Body" }]))).toBeUndefined();
  });
});

describe("titles", () => {
  it("joins the heading, the progress and the brand", () => {
    const title = stepTitle("About you", { current: 1, total: 3 });
    expect(title).toBe("About you - Step 1 of 3");
    expect(documentTitle(title, "Northfield Clinic")).toBe(
      "About you - Step 1 of 3 - Northfield Clinic",
    );
  });

  it("ends the title with what the header names, the form name included", () => {
    expect(brandText("Northfield Clinic", "Vehicle insurance quote", "Questionnaire")).toBe(
      "Northfield Clinic - Vehicle insurance quote",
    );
    expect(brandText(undefined, "Vehicle insurance quote", "Questionnaire")).toBe(
      "Vehicle insurance quote",
    );
    expect(brandText("Acme Insurance", undefined, "Questionnaire")).toBe("Acme Insurance");
    expect(brandText(undefined, undefined, "Questionnaire")).toBe("Questionnaire");
  });

  it("names a paginated view's instance and stands without a heading", () => {
    expect(stepTitle(undefined, { current: 2, total: 4, label: "Vehicle 2" })).toBe(
      "Step 2 of 4: Vehicle 2",
    );
  });
});
