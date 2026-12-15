import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { t } from "@/lib/i18n/en";
import type { ChoiceOptionView } from "@/lib/questions/types";

import { OptionGridEditor } from "./option-grid-editor";

const OPTIONS: readonly ChoiceOptionView[] = [
  { optionId: "opt_red", label: { en: "Red" } },
  { optionId: "opt_blue", label: { en: "Blue" } },
];

// The editor owns the options above it, so focus repair is read against the list a removal left.
function Harness() {
  const [options, setOptions] = useState<readonly ChoiceOptionView[]>(OPTIONS);
  return (
    <OptionGridEditor options={options} onChange={setOptions} issues={new Map()} isFrozen={false} />
  );
}

function pendingRow(): HTMLTextAreaElement {
  const row = document.querySelector<HTMLTextAreaElement>("[data-option-pending] textarea");
  if (row === null) throw new Error("no pending row is open");
  return row;
}

function grip(index: number): HTMLElement {
  const found = document.querySelector<HTMLElement>(
    `[data-option-index="${String(index)}"] [data-option-grip]`,
  );
  if (found === null) throw new Error(`no grip at row ${String(index)}`);
  return found;
}

function labelField(position: number): HTMLElement {
  return screen.getByRole("textbox", { name: t("questions.options.label", { position }) });
}

function addControl(): HTMLElement {
  return screen.getByRole("button", { name: t("questions.options.add") });
}

async function openPendingRow(control: HTMLElement): Promise<void> {
  fireEvent.click(control);
  await waitFor(() => {
    expect(document.activeElement).toBe(pendingRow());
  });
}

describe("a row that is abandoned unnamed hands its focus on", () => {
  it("gives it to the add control when the row was the last", async () => {
    render(<Harness />);
    await openPendingRow(addControl());

    fireEvent.keyDown(pendingRow(), { key: "Enter" });

    await waitFor(() => {
      expect(document.activeElement).toBe(addControl());
    });
    expect(screen.queryAllByRole("textbox", { name: /^Option \d+ label$/u })).toHaveLength(2);
  });

  it("gives it to the row that takes its place when it was opened between two", async () => {
    render(<Harness />);
    await openPendingRow(
      screen.getByRole("button", { name: t("questions.options.insertAbove", { row: "Blue" }) }),
    );

    fireEvent.keyDown(pendingRow(), { key: "Enter" });

    await waitFor(() => {
      expect(document.activeElement).toBe(labelField(2));
    });
    expect((labelField(2) as HTMLTextAreaElement).value).toBe("Blue");
  });
});

describe("removing a row", () => {
  it("focuses the grip of the row above the one that went", async () => {
    render(<Harness />);
    grip(1).focus();
    fireEvent.keyDown(grip(1), { key: "Enter" });

    fireEvent.click(
      screen.getByRole("menuitem", { name: t("questions.options.remove", { row: "Blue" }) }),
    );

    await waitFor(() => {
      expect(screen.queryAllByRole("textbox", { name: /^Option \d+ label$/u })).toHaveLength(1);
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(grip(0));
    });
  });
});

describe("pasting a list into an option label", () => {
  it("adds one option per line below the row and focuses the last", async () => {
    render(<Harness />);
    await openPendingRow(addControl());

    fireEvent.paste(pendingRow(), {
      clipboardData: { getData: () => "Green\nYellow\n\nPurple" },
    });

    await waitFor(() => {
      expect(document.activeElement).toBe(labelField(5));
    });
    const labels = screen
      .getAllByRole("textbox", { name: /^Option \d+ label$/u })
      .map((field) => (field as HTMLTextAreaElement).value);
    expect(labels).toEqual(["Red", "Blue", "Green", "Yellow", "Purple"]);
    expect(document.body.textContent).toContain("opt_purple");
  });

  it("leaves a single-line paste to the field", () => {
    render(<Harness />);
    const event = fireEvent.paste(labelField(1), { clipboardData: { getData: () => "Scarlet" } });
    expect(event).toBe(true);
    expect(screen.getAllByRole("textbox", { name: /^Option \d+ label$/u })).toHaveLength(2);
  });
});
