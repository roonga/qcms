import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { t } from "@/lib/i18n/en";

import { AddStepAction } from "./add-step-action.tsx";

describe("Add step, in the step navigator", () => {
  it("adds the named step and closes", async () => {
    const onAdd = vi.fn();
    render(<AddStepAction onAdd={onAdd} />);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: t("forms.steps.add") }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText(t("forms.steps.newTitle")), {
      target: { value: "  About you " },
    });
    fireEvent.click(screen.getByRole("button", { name: t("forms.steps.addDone") }));

    expect(onAdd).toHaveBeenCalledWith("About you");
    expect(dialog.isConnected).toBe(false);
  });

  it("puts the act first and Cancel last", async () => {
    render(<AddStepAction onAdd={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: t("forms.steps.add") }));
    await screen.findByRole("dialog");

    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((name) => name === t("forms.steps.addDone") || name === t("forms.action.cancel"));
    expect(names).toEqual([t("forms.steps.addDone"), t("forms.action.cancel")]);
  });

  it("adds nothing when cancelled", async () => {
    const onAdd = vi.fn();
    render(<AddStepAction onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: t("forms.steps.add") }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: t("forms.action.cancel") }));

    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
