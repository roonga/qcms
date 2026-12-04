import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { authoredMessageKeys, forWire, isConsent } from "@/lib/questions/definition";
import { IDLE_MUTATION, type MutationState } from "@/lib/questions/editor-state";
import { questionPanels } from "@/lib/questions/panels";
import type { QuestionDefinitionView } from "@/lib/questions/types";

import { QuestionEditor } from "./question-editor";

const BOOLEAN = {
  questionId: "q_terms_agreed",
  type: "boolean",
  label: { en: "Terms of service" },
  required: false,
} as unknown as QuestionDefinitionView;

const CONSENT = {
  ...BOOLEAN,
  required: true,
  yesLabel: { en: "I agree to the terms of service" },
  constraints: { requiredTrue: true },
} as unknown as QuestionDefinitionView;

function idle() {
  return vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(() =>
    Promise.resolve(IDLE_MUTATION),
  );
}

function renderEditor(definition: QuestionDefinitionView, panel: "content" | "booleanLabels") {
  return render(
    <QuestionEditor
      mode="edit"
      action={idle()}
      initialSlug="terms-agreed"
      initialDefinition={definition}
      version={1}
      addressedPanel={panel}
    />,
  );
}

function wireOf(container: HTMLElement): Record<string, unknown> {
  const input = container.querySelector<HTMLInputElement>('input[name="definition"]');
  return JSON.parse(input?.value ?? "{}") as Record<string, unknown>;
}

describe("the must-be-agreed-to switch", () => {
  it("is offered on a yes-or-no question", () => {
    renderEditor(BOOLEAN, "content");
    expect(screen.getByRole("checkbox", { name: /Must be agreed to/ })).toBeDefined();
  });

  it("is not offered on any other question type", () => {
    const text = { ...BOOLEAN, type: "shortText" } as unknown as QuestionDefinitionView;
    renderEditor(text, "content");
    expect(screen.queryByRole("checkbox", { name: /Must be agreed to/ })).toBeNull();
  });

  it("sets required and the constraint when it is turned on", () => {
    const { container } = renderEditor(BOOLEAN, "content");
    fireEvent.click(screen.getByRole("checkbox", { name: /Must be agreed to/ }));
    const wire = wireOf(container);
    expect(wire.required).toBe(true);
    expect(wire.constraints).toEqual({ requiredTrue: true });
  });

  it("leaves the question required and ordinary when it is turned off", () => {
    const { container } = renderEditor(CONSENT, "content");
    fireEvent.click(screen.getByRole("checkbox", { name: /Must be agreed to/ }));
    const wire = wireOf(container);
    expect(wire.required).toBe(true);
    expect(wire).not.toHaveProperty("constraints");
  });

  it("holds the required switch on while it is itself on", () => {
    renderEditor(CONSENT, "content");
    const required = screen.getByRole("checkbox", { name: /An answer is required/ });
    expect(required.getAttribute("aria-checked") ?? String(required.hasAttribute("checked"))).toBe(
      "true",
    );
    expect(required).toHaveProperty("disabled", true);
  });
});

describe("the label panel of a consent question", () => {
  it("offers the agreement and no No label", () => {
    const { container } = renderEditor(CONSENT, "booleanLabels");
    const panel = container.querySelector<HTMLElement>('[data-question-panel="booleanLabels"]');
    expect(panel).not.toBeNull();
    expect(within(panel!).getByLabelText(/Wording beside the checkbox/)).toBeDefined();
    expect(within(panel!).queryByLabelText(/negative choice/)).toBeNull();
  });

  it("still offers both labels on an ordinary yes-or-no question", () => {
    const { container } = renderEditor(BOOLEAN, "booleanLabels");
    const panel = container.querySelector<HTMLElement>('[data-question-panel="booleanLabels"]');
    expect(within(panel!).getByLabelText(/affirmative choice/)).toBeDefined();
    expect(within(panel!).getByLabelText(/negative choice/)).toBeDefined();
  });

  it("never sends a noLabel for a consent question", () => {
    const withNo = { ...CONSENT, noLabel: { en: "I do not agree" } } as QuestionDefinitionView;
    expect(forWire(withNo)).not.toHaveProperty("noLabel");
  });

  it("names the panel for its one label", () => {
    const panels = questionPanels(CONSENT);
    const labels = panels.find((one) => one.id === "booleanLabels");
    expect(labels?.label).toBe("Agreement");
    expect(labels?.fields).toEqual(["yesLabel"]);
  });
});

describe("the authorable message key follows the switch", () => {
  it("offers requiredTrue instead of required on a consent question", () => {
    expect(isConsent(CONSENT)).toBe(true);
    expect(authoredMessageKeys(CONSENT)).toEqual(["requiredTrue"]);
  });

  it("offers required on an ordinary required yes-or-no question", () => {
    const ordinary = { ...BOOLEAN, required: true } as QuestionDefinitionView;
    expect(authoredMessageKeys(ordinary)).toEqual(["required"]);
  });
});
