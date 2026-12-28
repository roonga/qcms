import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ChoiceOptionView } from "@/lib/questions/types";

import { OptionGridEditor } from "./option-grid-editor";

const OPTIONS: readonly ChoiceOptionView[] = [
  { optionId: "opt_breakdown", label: { en: "Breakdown" } },
  { optionId: "opt_windscreen", label: { en: "Windscreen" } },
  { optionId: "opt_none", label: { en: "None of these" } },
];

function renderGrid(options: readonly ChoiceOptionView[], canStandAlone = true, isFrozen = false) {
  const onChange = vi.fn<(next: readonly ChoiceOptionView[]) => void>();
  render(
    <OptionGridEditor
      options={options}
      onChange={onChange}
      issues={new Map()}
      isFrozen={isFrozen}
      canStandAlone={canStandAlone}
    />,
  );
  return onChange;
}

function toggles(): HTMLInputElement[] {
  return screen.getAllByRole<HTMLInputElement>("checkbox");
}

describe("the stands-alone toggle", () => {
  it("offers one box per option on a multi choice", () => {
    renderGrid(OPTIONS);
    expect(toggles()).toHaveLength(3);
    expect(toggles()[2]?.getAttribute("aria-label")).toBe("None of these is an only answer");
  });

  it("carries a visible name beside each box, for the width that drops the column header", () => {
    renderGrid(OPTIONS);
    const names = screen.getAllByText("Only answer", { selector: ".qcms-opt-alone__name" });
    expect(names).toHaveLength(3);
    // WCAG 2.5.3: the visible name has to sit inside the accessible one.
    for (const [index, name] of names.entries()) {
      const label = toggles()[index]?.getAttribute("aria-label") ?? "";
      expect(label.toLowerCase()).toContain((name.textContent ?? "").toLowerCase());
    }
  });

  it("freezes every box on a published version", () => {
    renderGrid(OPTIONS, true, true);
    expect(toggles()).toHaveLength(3);
    expect(toggles().every((box) => box.disabled)).toBe(true);
  });

  it("leaves every box live on a draft", () => {
    renderGrid(OPTIONS);
    expect(toggles().some((box) => box.disabled)).toBe(false);
  });

  it("is absent where the question is not a multi choice", () => {
    renderGrid(OPTIONS, false);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("moves the marked option last by default", () => {
    const onChange = renderGrid(OPTIONS);
    fireEvent.click(toggles()[0]!);
    expect(onChange).toHaveBeenCalledWith([
      { optionId: "opt_windscreen", label: { en: "Windscreen" } },
      { optionId: "opt_none", label: { en: "None of these" } },
      { optionId: "opt_breakdown", label: { en: "Breakdown" }, exclusive: true },
    ]);
  });

  it("allows only one per question, the editor clearing the previous mark", () => {
    const marked: readonly ChoiceOptionView[] = [
      { optionId: "opt_breakdown", label: { en: "Breakdown" } },
      { optionId: "opt_none", label: { en: "None of these" }, exclusive: true },
    ];
    const onChange = renderGrid(marked);
    expect(toggles()[1]?.checked).toBe(true);

    fireEvent.click(toggles()[0]!);
    expect(onChange).toHaveBeenCalledWith([
      { optionId: "opt_none", label: { en: "None of these" } },
      { optionId: "opt_breakdown", label: { en: "Breakdown" }, exclusive: true },
    ]);
  });

  it("unticking clears the mark and leaves the order as it stands", () => {
    const marked: readonly ChoiceOptionView[] = [
      { optionId: "opt_breakdown", label: { en: "Breakdown" } },
      { optionId: "opt_none", label: { en: "None of these" }, exclusive: true },
    ];
    const onChange = renderGrid(marked);
    fireEvent.click(toggles()[1]!);
    expect(onChange).toHaveBeenCalledWith([
      { optionId: "opt_breakdown", label: { en: "Breakdown" } },
      { optionId: "opt_none", label: { en: "None of these" } },
    ]);
  });
});
