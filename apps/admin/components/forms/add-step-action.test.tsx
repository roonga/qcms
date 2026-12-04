import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { requestAddStep } from "@/lib/forms/add-step-request";
import { t } from "@/lib/i18n/en";

vi.mock("@/lib/forms/builder-bridge", () => ({
  useBuilderRail: () => ({ add: vi.fn() }),
}));

const { AddStepButton, AddStepDialogHost } = await import("./add-step-action.tsx");

afterEach(() => {
  requestAddStep();
});

describe("Add step, in the heading row and hosted outside it", () => {
  it("opens its one dialog when the heading row asks for a step", async () => {
    render(
      <>
        <AddStepDialogHost />
        <AddStepButton />
      </>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: t("forms.steps.add") }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("opens the same dialog when the step navigator asks, with no button beside it", async () => {
    render(<AddStepDialogHost />);
    expect(screen.queryByRole("button", { name: t("forms.steps.add") })).toBeNull();

    requestAddStep();
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("opens nothing on a remount, because the request does not outlive the route", async () => {
    const first = render(<AddStepDialogHost />);
    requestAddStep();
    expect(await screen.findByRole("dialog")).toBeTruthy();
    first.unmount();

    render(<AddStepDialogHost />);
    expect(
      screen.queryByRole("dialog"),
      "a fresh host must not reopen a dialog the reader has left",
    ).toBeNull();
  });
});
