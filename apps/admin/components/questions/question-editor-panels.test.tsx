import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { t } from "@/lib/i18n/en";
import { QUESTION_FORM_ID } from "@/lib/questions/editor-bridge";
import { IDLE_MUTATION, type MutationState } from "@/lib/questions/editor-state";
import type { DefinitionIssue, QuestionDefinitionView } from "@/lib/questions/types";

import { QuestionEditor } from "./question-editor";
import { QuestionPanelRows } from "./question-panel-rows";
import { QuestionSave } from "./question-save";

const NUMBER_DEFINITION = {
  questionId: "q_accident_count",
  type: "number",
  label: { en: "Accidents in the last five years" },
  required: true,
  constraints: { min: 0, max: 20, integer: true },
} as unknown as QuestionDefinitionView;

function issue(path: readonly string[], message: string): DefinitionIssue {
  return { code: "INVALID_QUESTION_DEFINITION", message, path };
}

function refusing(issues: readonly DefinitionIssue[], message = "That definition was refused.") {
  return vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(() =>
    Promise.resolve({ status: "error", message, issues } as MutationState),
  );
}

function idle() {
  return vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(() =>
    Promise.resolve(IDLE_MUTATION),
  );
}

function SaveStandIn() {
  return <QuestionSave mode="edit" />;
}

async function save(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await Promise.resolve();
  });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/questions/q_accident_count");
});

describe("which panel the column shows", () => {
  it("renders the panel the address names, and none of the others", () => {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={idle()}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="constraints"
        />
        <SaveStandIn />
      </>,
    );
    expect(screen.getByRole("group", { name: "Answer limits" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Smallest value" })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Label" })).toBeNull();
  });

  it("offers a longText both length bounds and no pattern", () => {
    render(
      <QuestionEditor
        mode="edit"
        action={idle()}
        initialSlug="what-happened"
        initialDefinition={
          {
            questionId: "q_what_happened",
            type: "longText",
            label: { en: "What happened?" },
            constraints: { minLength: 40, maxLength: 2000 },
          } as unknown as QuestionDefinitionView
        }
        version={1}
        addressedPanel="constraints"
      />,
    );
    expect(screen.getByRole("textbox", { name: t("questions.constraint.minLength") })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: t("questions.constraint.maxLength") })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Pattern" })).toBeNull();
  });

  it("carries the id the rail row controls on the panel's own section", () => {
    const { container } = render(
      <QuestionEditor
        mode="edit"
        action={idle()}
        initialSlug="accident-count"
        initialDefinition={NUMBER_DEFINITION}
        version={1}
        addressedPanel="constraints"
      />,
    );
    expect(container.querySelector("#panel-constraints")).toBeTruthy();
    expect(container.querySelectorAll("[data-question-panel]")).toHaveLength(1);
  });

  it("shows every panel where there is no rail to switch them", () => {
    const { container } = render(
      <QuestionEditor
        mode="create"
        action={idle()}
        initialSlug=""
        initialDefinition={NUMBER_DEFINITION}
        version={1}
      />,
    );
    expect(container.querySelectorAll("[data-question-panel]").length).toBeGreaterThan(1);
    expect(screen.getByRole("textbox", { name: "Label" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Smallest value" })).toBeTruthy();
  });
});

describe("the preview panel", () => {
  const PREVIEW = <div data-testid="stub-preview">the compiled respondent view</div>;

  function withPreview(panel: "content" | "preview") {
    return render(
      <>
        <QuestionEditor
          mode="edit"
          action={idle()}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel={panel}
          preview={PREVIEW}
        />
        <QuestionPanelRows panels={[]} selected={panel} />
      </>,
    );
  }

  it("renders the slot the server handed in, and nothing of the form with it", () => {
    withPreview("preview");
    expect(screen.getByTestId("stub-preview")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Label" })).toBeNull();
  });

  it("is the last row of the rail, after everything the author can edit", () => {
    withPreview("content");
    const labels = screen.getAllByRole("link").map((node) => node.textContent ?? "");
    const rows = labels.filter((text) =>
      /^(Content|Answer limits|Validation messages|Preview)/u.test(text),
    );
    expect(rows[rows.length - 1]).toContain("Preview");
  });

  it("says nothing about being behind until the editor is actually holding an edit", async () => {
    withPreview("preview");
    expect(screen.queryByText(/latest changes here/u)).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: /^Content/u }));
    const label = await screen.findByRole("textbox", { name: "Label" });
    fireEvent.change(label, { target: { value: "Accidents in the last three years" } });
    fireEvent.click(screen.getByRole("link", { name: /^Preview/u }));

    await waitFor(() => {
      expect(screen.getByText(/latest changes here/u)).toBeTruthy();
    });
    expect(screen.getByTestId("stub-preview")).toBeTruthy();
  });

  it("keeps the stale notice for an edit made WHILE the save was in flight", async () => {
    let settle: ((state: MutationState) => void) | undefined;
    const holding = vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(
      () =>
        new Promise<MutationState>((resolve) => {
          settle = resolve;
        }),
    );

    render(
      <>
        <QuestionEditor
          mode="edit"
          action={holding}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="content"
          preview={PREVIEW}
        />
        <QuestionPanelRows panels={[]} selected="content" />
        <SaveStandIn />
      </>,
    );

    fireEvent.click(screen.getByRole("link", { name: /^Preview/u }));
    await waitFor(() => {
      expect(screen.getByTestId("stub-preview")).toBeTruthy();
    });
    expect(screen.queryByText(/latest changes here/u)).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: /^Content/u }));
    const label = await screen.findByRole("textbox", { name: "Label" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
      await Promise.resolve();
    });
    expect(holding, "the save is in flight").toHaveBeenCalledTimes(1);
    fireEvent.change(label, { target: { value: "Typed while the save was in flight" } });

    await act(async () => {
      settle?.({ status: "saved", issues: [] });
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("link", { name: /^Preview/u }));
    await waitFor(() => {
      expect(
        screen.getByText(/latest changes here/u),
        "the preview is behind by the edit made during the save, and must say so",
      ).toBeTruthy();
    });
  });

  it("never appears where there is no saved version to show", () => {
    render(
      <>
        <QuestionEditor
          mode="create"
          action={idle()}
          initialSlug=""
          initialDefinition={NUMBER_DEFINITION}
          version={1}
        />
        <SaveStandIn />
      </>,
    );
    expect(screen.queryByTestId("stub-preview")).toBeNull();
    expect(document.querySelector('[data-question-panel="preview"]')).toBeNull();
  });
});

describe("the rail row and the column, in two React trees", () => {
  function bothTrees(addressedPanel: "content" | "constraints" = "content") {
    return render(
      <>
        <QuestionEditor
          mode="edit"
          action={idle()}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel={addressedPanel}
        />
        <RailStandIn selected={addressedPanel} />
      </>,
    );
  }

  it("switches the column when a rail row is pressed, and marks that row current", async () => {
    bothTrees();
    expect(screen.getByRole("textbox", { name: "Label" })).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: /^Answer limits/u }));

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Smallest value" })).toBeTruthy();
    });
    expect(screen.queryByRole("textbox", { name: "Label" })).toBeNull();
    expect(screen.getByRole("link", { name: /^Answer limits/u }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  it("writes the chosen panel into the address, so a reload keeps it", () => {
    bothTrees();
    fireEvent.click(screen.getByRole("link", { name: /^Answer limits/u }));
    expect(window.location.search).toBe("?panel=constraints");
    expect(window.location.pathname).toBe("/questions/q_accident_count");
  });

  it("follows the live document, so a panel appears as soon as its fields exist", async () => {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={idle()}
          initialSlug="notes"
          initialDefinition={
            {
              questionId: "q_notes",
              type: "longText",
              label: { en: "Anything else" },
            } as unknown as QuestionDefinitionView
          }
          version={1}
          addressedPanel="content"
        />
        <RailStandIn selected="content" />
      </>,
    );
    expect(screen.queryByRole("link", { name: /^Validation messages/u })).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: "An answer is required" }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /^Validation messages/u })).toBeTruthy();
    });
    expect(screen.getByRole("link", { name: /^Content/u }).textContent).toContain("Required");
  });
});

describe("where a refused save puts the author", () => {
  it("opens the first panel with an issue and focuses the offending control", async () => {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={refusing([
            issue(["constraints", "max"], "Largest value must be above the smallest."),
            issue(["label"], "A label is required."),
          ])}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="constraints"
        />
        <SaveStandIn />
      </>,
    );
    await save();

    const label = await screen.findByRole("textbox", { name: "Label" });
    await waitFor(() => {
      expect(document.activeElement).toBe(label);
    });
    expect(label.getAttribute("aria-invalid")).toBe("true");
    expect(window.location.search).toBe("?panel=content");
  });

  it("stays on a panel it is already showing and still moves focus into it", async () => {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={refusing([issue(["constraints", "max"], "Largest value is out of range.")])}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="constraints"
        />
        <SaveStandIn />
      </>,
    );
    await save();

    const largest = screen.getByRole("textbox", { name: "Largest value" });
    await waitFor(() => {
      expect(document.activeElement).toBe(largest);
    });
  });

  it("focuses the error summary when no panel can show what was refused", async () => {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={refusing([issue([], "This question cannot be stored as written.")])}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="constraints"
        />
        <SaveStandIn />
      </>,
    );
    await save();

    const summary = await screen.findByTestId("qcms-question-errors");
    await waitFor(() => {
      expect(document.activeElement).toBe(summary);
    });
    expect(summary.textContent).toContain("This question cannot be stored as written.");
    expect(screen.getByRole("textbox", { name: "Largest value" })).toBeTruthy();
  });

  it("badges the rail row of every panel carrying an issue, and no others", async () => {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={refusing([
            issue(["label"], "A label is required."),
            issue(["constraints", "min"], "Smallest value is out of range."),
            issue(["constraints", "max"], "Largest value is out of range."),
          ])}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="content"
        />
        <RailStandIn selected="content" />
        <SaveStandIn />
      </>,
    );
    await save();

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: /^Content/u }).querySelector("[data-issues]")?.textContent,
      ).toBe("1 issue");
    });
    expect(
      screen.getByRole("link", { name: /^Answer limits/u }).querySelector("[data-issues]")
        ?.textContent,
    ).toBe("2 issues");
    expect(
      screen.getByRole("link", { name: /^Validation messages/u }).querySelector("[data-issues]"),
      "a panel with nothing refused carries no all-clear either",
    ).toBeNull();
  });

  it("works with no rail rendered at all, which is every narrow viewport", async () => {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={refusing([issue(["label"], "A label is required.")])}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="constraints"
        />
        <SaveStandIn />
      </>,
    );
    await save();

    const label = await screen.findByRole("textbox", { name: "Label" });
    await waitFor(() => {
      expect(document.activeElement).toBe(label);
    });
  });
});

describe("a number's decimal scale", () => {
  const SCALED = {
    questionId: "q_amount",
    type: "number",
    label: { en: "Amount payable" },
    constraints: {},
  } as unknown as QuestionDefinitionView;

  function openEditor(definition: QuestionDefinitionView = SCALED) {
    render(
      <>
        <QuestionEditor
          mode="create"
          action={idle()}
          initialSlug=""
          initialDefinition={definition}
          version={1}
        />
        <SaveStandIn />
      </>,
    );
  }

  const decimalPlaces = (): HTMLInputElement =>
    screen.getByRole<HTMLInputElement>("textbox", { name: "Decimal places" });
  const wholeNumbers = (): HTMLInputElement =>
    screen.getByRole<HTMLInputElement>("checkbox", { name: "Whole numbers only" });

  function type(field: HTMLElement, value: string): void {
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  }

  it("offers the field beside the bounds on a number question", () => {
    openEditor();
    expect(decimalPlaces()).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Smallest value" })).toBeTruthy();
  });

  it("offers it on no other question type", () => {
    openEditor({
      questionId: "q_notes",
      type: "longText",
      label: { en: "Anything else" },
      constraints: {},
    } as unknown as QuestionDefinitionView);
    expect(screen.queryByRole("textbox", { name: "Decimal places" })).toBeNull();
  });

  it("setting a scale unticks whole numbers only", async () => {
    openEditor({ ...SCALED, constraints: { integer: true } });
    expect(wholeNumbers().checked).toBe(true);

    type(decimalPlaces(), "2");

    await waitFor(() => {
      expect(wholeNumbers().checked).toBe(false);
    });
    expect(decimalPlaces().value).toBe("2");
  });

  it("ticking whole numbers only clears the scale", async () => {
    openEditor({ ...SCALED, constraints: { decimalPlaces: 2 } });
    expect(decimalPlaces().value).toBe("2");

    fireEvent.click(wholeNumbers());

    await waitFor(() => {
      expect(decimalPlaces().value).toBe("");
    });
    expect(wholeNumbers().checked).toBe(true);
  });

  it("brings its message field with it, and takes it away again", async () => {
    openEditor();
    const messageName = "Message when the answer has too many decimal places";
    expect(screen.queryByRole("textbox", { name: messageName })).toBeNull();

    type(decimalPlaces(), "2");

    const message = await screen.findByRole("textbox", { name: messageName });
    expect(message.getAttribute("placeholder")).toBe("Answer must have at most 2 decimal places");

    type(decimalPlaces(), "");

    await waitFor(() => {
      expect(screen.queryByRole("textbox", { name: messageName })).toBeNull();
    });
  });

  const smallest = (): HTMLInputElement =>
    screen.getByRole<HTMLInputElement>("textbox", { name: "Smallest value" });
  const largest = (): HTMLInputElement =>
    screen.getByRole<HTMLInputElement>("textbox", { name: "Largest value" });

  it("keeps a bound the question's own scale allows, at four places", async () => {
    openEditor({ ...SCALED, constraints: { decimalPlaces: 4 } });

    type(smallest(), "0.0005");

    await waitFor(() => {
      expect(smallest().value).toBe("0.0005");
    });
  });

  it("keeps a bound at the deepest scale a question may carry", async () => {
    openEditor({ ...SCALED, constraints: { decimalPlaces: 6 } });

    type(largest(), "9.123456");

    await waitFor(() => {
      expect(largest().value).toBe("9.123456");
    });
  });

  it("still allows three places where the question carries no scale", async () => {
    openEditor();

    type(smallest(), "0.125");

    await waitFor(() => {
      expect(smallest().value).toBe("0.125");
    });
  });

  it("shows a saved bound in full after the scale beneath it is lowered", async () => {
    openEditor({
      ...SCALED,
      constraints: { decimalPlaces: 6, min: 0.000005, max: 1000.1235 },
    });
    expect(smallest().value).toBe("0.000005");
    expect(largest().value).toBe("1,000.1235");

    type(decimalPlaces(), "2");

    await waitFor(() => {
      expect(decimalPlaces().value).toBe("2");
    });
    expect(smallest().value).toBe("0.000005");
    expect(largest().value).toBe("1,000.1235");
  });
});

describe("saving again after a refusal", () => {
  function refusingOnce(issues: readonly DefinitionIssue[]) {
    let calls = 0;
    return vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(() => {
      calls += 1;
      return Promise.resolve(
        (calls === 1
          ? { status: "error", message: "That definition was refused.", issues }
          : { status: "saved" }) as MutationState,
      );
    });
  }

  function editorForm(): HTMLFormElement {
    const form = document.getElementById(QUESTION_FORM_ID);
    if (!(form instanceof HTMLFormElement)) throw new Error("the editor renders a form");
    return form;
  }

  function openRefusing(
    action: (state: MutationState, formData: FormData) => Promise<MutationState>,
  ) {
    render(
      <>
        <QuestionEditor
          mode="edit"
          action={action}
          initialSlug="accident-count"
          initialDefinition={NUMBER_DEFINITION}
          version={1}
          addressedPanel="constraints"
        />
        <SaveStandIn />
      </>,
    );
  }

  it("leaves the browser nothing to refuse, so correcting the paired field posts again", async () => {
    const action = refusingOnce([
      issue(["constraints", "min"], t("questions.issue.numberMinAboveMax")),
    ]);
    openRefusing(action);
    await save();

    const min = await screen.findByRole<HTMLInputElement>("textbox", { name: "Smallest value" });
    expect(min.getAttribute("aria-invalid"), "the refusal still marks the field").toBe("true");
    expect(min.validity.customError, "and marks it in the ARIA encoding alone").toBe(false);
    expect(editorForm().checkValidity(), "so the browser blocks no later submit").toBe(true);

    const max = screen.getByRole<HTMLInputElement>("textbox", { name: "Largest value" });
    fireEvent.change(max, { target: { value: "40" } });
    fireEvent.blur(max);
    await save();

    expect(action).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(t("questions.editor.saved"))).toBeTruthy();
  });

  it("posts the correction the author made, not the document that was refused", async () => {
    const action = refusingOnce([
      issue(["constraints", "min"], t("questions.issue.numberMinAboveMax")),
    ]);
    openRefusing(action);
    await save();

    await screen.findByText(t("questions.issue.numberMinAboveMax"));
    const max = screen.getByRole<HTMLInputElement>("textbox", { name: "Largest value" });
    fireEvent.change(max, { target: { value: "40" } });
    fireEvent.blur(max);

    const wire = editorForm().querySelector<HTMLInputElement>('input[name="definition"]');
    await waitFor(() => {
      const sent = JSON.parse(wire?.value ?? "{}") as { readonly constraints?: unknown };
      expect(sent.constraints).toMatchObject({ min: 0, max: 40 });
    });
  });
});

function RailStandIn({ selected }: { readonly selected: "content" | "constraints" }) {
  return <QuestionPanelRows panels={[]} selected={selected} />;
}
