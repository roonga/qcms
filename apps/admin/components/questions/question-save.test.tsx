import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { QuestionSave } from "./question-save.tsx";
import { t } from "../../lib/i18n/index.ts";
import { usePublishQuestionSave } from "../../lib/questions/editor-bridge.ts";

const IDLE = { isPending: false };
const PENDING = { isPending: true };

function Harness({
  mode,
  isPending,
}: {
  readonly mode: "create" | "edit";
  readonly isPending: boolean;
}) {
  usePublishQuestionSave(isPending ? PENDING : IDLE);
  return <QuestionSave mode={mode} />;
}

describe("the question save button while a save is on its way", () => {
  it("says the draft is being created, and cannot be pressed again", async () => {
    render(<Harness mode="create" isPending />);
    const button = await screen.findByRole("button", { name: t("questions.create.submitting") });
    expect(button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true").toBe(
      true,
    );
  });

  it("says it is saving an existing draft", async () => {
    render(<Harness mode="edit" isPending />);
    expect(await screen.findByRole("button", { name: t("questions.editor.saving") })).toBeTruthy();
  });

  it("names the action itself when nothing is pending", async () => {
    render(<Harness mode="create" isPending={false} />);
    expect(await screen.findByRole("button", { name: t("questions.create.submit") })).toBeTruthy();
  });
});
