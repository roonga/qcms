import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { QuestionHeading } from "./question-heading.tsx";

describe("the question page heading (issue 1405, item 5a)", () => {
  it("is the label alone, with the id and version beside it", () => {
    render(
      <QuestionHeading
        questionId="q_agency_provider"
        label={{ en: "Agency/provider" }}
        version={3}
        status="draft"
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Agency/provider");
    expect(screen.getByRole("heading", { level: 1, name: "Agency/provider" })).toBeTruthy();
    const meta = screen.getByTestId("qcms-question-head-meta");
    expect(meta.textContent).toBe("q_agency_provider · Version 3 Draft");
    expect(meta.querySelector(".qcms-question-id")?.textContent).toBe("q_agency_provider");
  });

  it("keeps an accented label as written", () => {
    render(
      <QuestionHeading
        questionId="q_cafe"
        label={{ en: "Café crème préféré" }}
        version={1}
        status="published"
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Café crème préféré" })).toBeTruthy();
  });

  it("falls back to the id for a blank label, and does not repeat it", () => {
    render(
      <QuestionHeading questionId="q_blank" label={{ en: "   " }} version={2} status="draft" />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("q_blank");
    expect(screen.getByTestId("qcms-question-head-meta").textContent).toBe("Version 2 Draft");
  });

  it("falls back to the id when the version has no label", () => {
    render(
      <QuestionHeading questionId="q_none" label={undefined} version={1} status="deprecated" />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "q_none" })).toBeTruthy();
  });
});
