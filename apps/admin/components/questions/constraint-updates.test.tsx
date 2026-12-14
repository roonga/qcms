import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { t } from "@/lib/i18n/en";
import { IDLE_MUTATION, type MutationState } from "@/lib/questions/editor-state";
import { formatPatternNamed } from "@/lib/questions/format-patterns";
import type { ConstraintsView, QuestionDefinitionView, QuestionType } from "@/lib/questions/types";

import { ConstraintsEditor } from "./constraints-editor";
import { QuestionEditor } from "./question-editor";

type Update = (previous: ConstraintsView) => ConstraintsView;

function openPanel(type: QuestionType, constraints: ConstraintsView) {
  const onChange = vi.fn<(update: Update) => void>();
  render(
    <ConstraintsEditor
      type={type}
      constraints={constraints}
      issues={new Map()}
      isFrozen={false}
      onChange={onChange}
    />,
  );
  return onChange;
}

function lastUpdate(onChange: ReturnType<typeof openPanel>): Update {
  const update = onChange.mock.calls.at(-1)?.[0];
  if (update === undefined) throw new Error("the panel reported no change");
  return update;
}

function type(field: HTMLElement, value: string): void {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

// The companion change that landed in the same tick: a panel spreading its own rendered props
// would answer with the constraints it was built from and drop it.
const LANDED: ConstraintsView = { min: 5 };

describe("a constraint panel composes onto the live constraints", () => {
  it("writes a bound onto what it is given, not onto what it rendered", () => {
    const onChange = openPanel("number", { min: 1 });
    type(screen.getByRole("textbox", { name: t("questions.constraint.max") }), "9");
    expect(lastUpdate(onChange)(LANDED)).toEqual({ min: 5, max: 9 });
  });

  it("writes a length bound onto what it is given", () => {
    const onChange = openPanel("shortText", { minLength: 1 });
    type(screen.getByRole("textbox", { name: t("questions.constraint.maxLength") }), "80");
    expect(lastUpdate(onChange)({ minLength: 4 })).toEqual({ minLength: 4, maxLength: 80 });
  });

  it("keeps the exclusion between a scale and whole numbers on the live constraints", () => {
    const onChange = openPanel("number", {});
    type(screen.getByRole("textbox", { name: t("questions.constraint.decimalPlaces") }), "2");
    expect(lastUpdate(onChange)({ integer: true, min: 5 })).toEqual({
      integer: false,
      decimalPlaces: 2,
      min: 5,
    });

    fireEvent.click(screen.getByRole("checkbox", { name: t("questions.constraint.integer") }));
    expect(lastUpdate(onChange)({ decimalPlaces: 2, min: 5 })).toEqual({
      integer: true,
      decimalPlaces: undefined,
      min: 5,
    });
  });

  it("writes a pattern onto the live constraints", () => {
    const onChange = openPanel("shortText", { minLength: 1 });
    type(screen.getByRole("textbox", { name: t("questions.constraint.pattern") }), "^A");
    expect(lastUpdate(onChange)({ minLength: 4 })).toEqual({ minLength: 4, pattern: "^A" });
  });

  it("writes a date bound onto the live constraints", { timeout: 30_000 }, async () => {
    const user = userEvent.setup();
    const onChange = openPanel("date", {});

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(
          `${t("questions.constraint.latest")}: ${t("questions.constraint.boundMode")}$`,
          "u",
        ),
      }),
    );
    await user.click(
      screen.getByRole("option", { name: t("questions.constraint.boundModeToday") }),
    );

    expect(lastUpdate(onChange)({ min: "2026-02-02" })).toEqual({
      min: "2026-02-02",
      max: { relativeTo: "today" },
    });
  });
});

describe("applying a format writes onto the live document", () => {
  const CONTACT = {
    questionId: "q_contact",
    type: "shortText",
    label: { en: "Contact" },
    required: true,
    constraints: { minLength: 2 },
  } as unknown as QuestionDefinitionView;

  function documentOf(): { readonly constraints?: unknown; readonly messages?: unknown } {
    const input = document.querySelector<HTMLInputElement>('input[name="definition"]');
    return JSON.parse(input?.value ?? "{}") as { readonly constraints?: unknown };
  }

  it("keeps the bounds the author already wrote", { timeout: 30_000 }, async () => {
    const user = userEvent.setup();
    render(
      <QuestionEditor
        mode="edit"
        action={vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(() =>
          Promise.resolve(IDLE_MUTATION),
        )}
        initialSlug="contact"
        initialDefinition={CONTACT}
        version={1}
        addressedPanel="constraints"
      />,
    );

    await user.click(
      screen.getByRole("button", { name: new RegExp(t("questions.constraint.format"), "u") }),
    );
    await user.click(screen.getByRole("option", { name: t("questions.format.email") }));
    await user.click(screen.getByRole("button", { name: t("questions.constraint.formatApply") }));

    const email = formatPatternNamed("email");
    expect(documentOf().constraints).toEqual({
      minLength: 2,
      pattern: email?.pattern,
      maxLength: email?.maxLength,
    });
    expect(documentOf().messages).toEqual({ pattern: { en: email?.message } });
  });
});
