import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QUESTION_FORM_ID } from "@/lib/questions/editor-bridge";
import { IDLE_MUTATION, type MutationState } from "@/lib/questions/editor-state";
import type { QuestionDefinitionView } from "@/lib/questions/types";

import { QuestionEditor } from "./question-editor";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const TEXT = {
  questionId: "q_agency_provider",
  type: "shortText",
  label: { en: "Agency/provider" },
  required: false,
  constraints: {},
} as unknown as QuestionDefinitionView;

function editor(
  action: (state: MutationState, formData: FormData) => Promise<MutationState>,
  isFrozen = false,
) {
  return render(
    <>
      <a href="/forms">Forms</a>
      <QuestionEditor
        mode="edit"
        action={action}
        initialSlug="agency-provider"
        initialDefinition={TEXT}
        version={2}
        isFrozen={isFrozen}
        addressedPanel="content"
      />
    </>,
  );
}

let passed = 0;
function countPassed(event: MouseEvent): void {
  if (!event.defaultPrevented) passed += 1;
  event.preventDefault();
}

beforeEach(() => {
  passed = 0;
  document.addEventListener("click", countPassed);
  window.history.replaceState(null, "", "/questions/q_agency_provider");
});

afterEach(() => {
  document.removeEventListener("click", countPassed);
});

function idle() {
  return vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(() =>
    Promise.resolve(IDLE_MUTATION),
  );
}

describe("the question editor's unsaved-edits guard (issue 1087, A16)", () => {
  it("lets a link through when nothing changed", async () => {
    const user = userEvent.setup();
    editor(idle());
    await user.click(screen.getByRole("link", { name: "Forms" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(passed).toBe(1);
  });

  it("asks before a link discards an edited label", async () => {
    const user = userEvent.setup();
    editor(idle());
    fireEvent.change(screen.getByRole("textbox", { name: /Label/ }), {
      target: { value: "Agency or provider" },
    });
    await user.click(screen.getByRole("link", { name: "Forms" }));
    expect(await screen.findByRole("alertdialog", { name: "Leave without saving?" })).toBeTruthy();
    expect(passed).toBe(0);
  });

  it("lets a link through again once the edit is saved", async () => {
    const user = userEvent.setup();
    const action = vi.fn<(state: MutationState, formData: FormData) => Promise<MutationState>>(() =>
      Promise.resolve({ status: "saved" }),
    );
    editor(action);
    fireEvent.change(screen.getByRole("textbox", { name: /Label/ }), {
      target: { value: "Agency or provider" },
    });
    const form = document.getElementById(QUESTION_FORM_ID) as HTMLFormElement;
    await act(async () => {
      form.requestSubmit();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByText(/saved/i)).toBeTruthy();
    });

    await user.click(screen.getByRole("link", { name: "Forms" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(passed).toBe(1);
  });

  it("never guards a frozen version", async () => {
    const user = userEvent.setup();
    editor(idle(), true);
    await user.click(screen.getByRole("link", { name: "Forms" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
