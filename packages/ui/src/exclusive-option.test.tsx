import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { applyExclusiveSelection, exclusiveOptionOf } from "./exclusive-option.ts";
import { loadGoldenForms } from "./test-support/golden.ts";
import { ControlledHost } from "./test-support/host.tsx";

import type { A2UIStepDocument } from "./A2UIStepRenderer.tsx";

const COVER = "q_ex_cover";

const form = loadGoldenForms().find((f) => f.version === "v5" && f.form === "exclusive-option");
if (!form) throw new Error("exclusive-option v5 golden not found");

function isChecked(name: string): boolean {
  return (screen.getByRole("checkbox", { name }) as HTMLInputElement).checked;
}

function coverStep(): A2UIStepDocument {
  const step = form!.compiled.documents[0];
  if (step === undefined) throw new Error("no compiled step");
  return step;
}

describe("applyExclusiveSelection", () => {
  it("clears the others when the standalone option is ticked", () => {
    expect(applyExclusiveSelection(["opt_a"], ["opt_a", "opt_none"], "opt_none")).toEqual([
      "opt_none",
    ]);
  });

  it("clears a ticked standalone option when an ordinary one is ticked", () => {
    expect(applyExclusiveSelection(["opt_none"], ["opt_none", "opt_a"], "opt_none")).toEqual([
      "opt_a",
    ]);
  });

  it("leaves a selection of ordinary options alone", () => {
    expect(applyExclusiveSelection(["opt_a"], ["opt_a", "opt_b"], "opt_none")).toEqual([
      "opt_a",
      "opt_b",
    ]);
  });

  it("passes an untick of the standalone option straight through", () => {
    expect(applyExclusiveSelection(["opt_none"], [], "opt_none")).toEqual([]);
  });

  it("is the identity where no option stands alone", () => {
    expect(applyExclusiveSelection(["opt_none"], ["opt_none", "opt_a"], undefined)).toEqual([
      "opt_none",
      "opt_a",
    ]);
  });
});

describe("the compiled marker reaches the group", () => {
  it("names the option the golden document carries", () => {
    const group = coverStep().root;
    const found = JSON.stringify(group).includes('"exclusive"');
    expect(found).toBe(true);
    const flex = Array.isArray(group.children) ? group.children[0] : undefined;
    const fields = flex !== undefined && Array.isArray(flex.children) ? flex.children : [];
    const node = fields.find((child) => child.props?.name === COVER);
    expect(exclusiveOptionOf(node?.props)).toEqual({ optionId: "opt_none" });
  });
});

describe("clearing works both ways over the group's controlled value", { timeout: 30_000 }, () => {
  it("ticking the standalone option clears the ordinary ones", async () => {
    const user = userEvent.setup();
    const changes = vi.fn();
    render(<ControlledHost document={coverStep()} onChange={changes} />);

    await user.click(screen.getByRole("checkbox", { name: "Breakdown" }));
    await user.click(screen.getByRole("checkbox", { name: "Windscreen" }));
    expect(changes).toHaveBeenLastCalledWith(COVER, ["opt_breakdown", "opt_windscreen"]);

    await user.click(screen.getByRole("checkbox", { name: "None of these" }));
    expect(changes).toHaveBeenLastCalledWith(COVER, ["opt_none"]);
    expect(isChecked("Breakdown")).toBe(false);
    expect(isChecked("Windscreen")).toBe(false);
    expect(isChecked("None of these")).toBe(true);
  });

  it("ticking an ordinary option clears a ticked standalone one", async () => {
    const user = userEvent.setup();
    const changes = vi.fn();
    render(<ControlledHost document={coverStep()} onChange={changes} />);

    await user.click(screen.getByRole("checkbox", { name: "None of these" }));
    expect(changes).toHaveBeenLastCalledWith(COVER, ["opt_none"]);

    await user.click(screen.getByRole("checkbox", { name: "Hire car" }));
    expect(changes).toHaveBeenLastCalledWith(COVER, ["opt_hire_car"]);
    expect(isChecked("None of these")).toBe(false);
    expect(isChecked("Hire car")).toBe(true);
  });

  it("leaves a group with no standalone option untouched", async () => {
    const user = userEvent.setup();
    const changes = vi.fn();
    render(<ControlledHost document={coverStep()} onChange={changes} />);

    await user.click(screen.getByRole("checkbox", { name: "Tow bar" }));
    await user.click(screen.getByRole("checkbox", { name: "Roof rack" }));
    expect(changes).toHaveBeenLastCalledWith("q_ex_extras", ["opt_tow_bar", "opt_roof_rack"]);
  });

  it("commits once when focus leaves the group, however many boxes moved (ADR-31)", async () => {
    const user = userEvent.setup();
    const blurs = vi.fn();
    render(<ControlledHost document={coverStep()} onBlur={blurs} />);

    await user.click(screen.getByRole("checkbox", { name: "Breakdown" }));
    await user.click(screen.getByRole("checkbox", { name: "Hire car" }));
    await user.click(screen.getByRole("checkbox", { name: "None of these" }));
    expect(blurs).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox", { name: "Tow bar" }));
    expect(blurs.mock.calls.filter(([name]) => name === COVER)).toHaveLength(1);
  });
});
