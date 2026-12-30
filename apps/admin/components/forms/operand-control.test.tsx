import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { OperandControl } from "./operand-control.tsx";

const CHOICES = [
  { value: "opt_full", label: "Full cover" },
  { value: "opt_basic", label: "Basic cover" },
] as const;

describe("a choice operand", () => {
  it("shows option labels and stores option IDs", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <OperandControl
        kind="optionList"
        label="Value"
        options={CHOICES}
        value={["opt_full"]}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("checkbox", { name: "Full cover" })).toBeTruthy();
    expect(screen.queryByText("opt_full")).toBeNull();

    await user.click(screen.getByRole("checkbox", { name: "Basic cover" }));
    expect(onChange).toHaveBeenLastCalledWith(["opt_full", "opt_basic"]);
  });

  it("names the chosen option by its label in a single choice", () => {
    render(
      <OperandControl
        kind="option"
        label="Value"
        options={CHOICES}
        value="opt_basic"
        onChange={() => undefined}
      />,
    );

    expect(screen.getByRole("button", { name: /Basic cover/u })).toBeTruthy();
    expect(screen.queryByText("opt_basic")).toBeNull();
  });
});
