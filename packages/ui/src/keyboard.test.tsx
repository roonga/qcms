import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { loadGoldenForms } from "./test-support/golden.ts";
import { ControlledHost } from "./test-support/host.tsx";

function isChecked(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement) return element.checked;
  return element.getAttribute("aria-checked") === "true";
}

const kitchen = loadGoldenForms().find((f) => f.version === "v2" && f.form === "kitchen-sink");
if (!kitchen) throw new Error("kitchen-sink v2 golden not found");
const stepHealth = kitchen.compiled.documents.find((d) => d.stepId === "stp_history");
if (!stepHealth) throw new Error("stp_history not found");

const consent = loadGoldenForms().find((f) => f.version === "v5" && f.form === "consent");
if (!consent) throw new Error("consent v5 golden not found");
const stepAgreements = consent.compiled.documents.find((d) => d.stepId === "stp_agreements");
if (!stepAgreements) throw new Error("stp_agreements not found");

function agreementBox(groupName: RegExp): HTMLElement {
  return within(screen.getByRole("group", { name: groupName })).getByRole("checkbox");
}
const exclusive = loadGoldenForms().find(
  (f) => f.version === "v5" && f.form === "exclusive-option",
);
if (!exclusive) throw new Error("exclusive-option v5 golden not found");
const [stepCover] = exclusive.compiled.documents;
if (!stepCover) throw new Error("no compiled step on exclusive-option");

// Use a file-level budget because rendering cost scales with runner CPU share.
describe("kitchen-sink keyboard walkthrough", { timeout: 30_000 }, () => {
  it("Tab visits every control in document order and never the honeypot", async () => {
    const user = userEvent.setup();
    const { container } = render(<ControlledHost document={stepHealth} />);

    // A roving-tabindex RadioGroup exposes one tab stop; every other control is its
    // own.
    const expected = [
      screen.getByRole("radio", { name: "Yes" }),
      screen.getByRole("textbox", { name: /how many/i }),
      screen.getByRole("checkbox", { name: "Diabetes" }),
      screen.getByRole("checkbox", { name: "Asthma" }),
      screen.getByRole("checkbox", { name: "Heart disease" }),
      screen.getByRole("checkbox", { name: "None of the above" }),
      screen.getByRole("textbox", { name: /Relevant medical history/ }),
    ];

    for (const element of expected) {
      await user.tab();
      expect(document.activeElement).toBe(element);
    }

    const honeypot = container.querySelector('input[name="website"]');
    expect(honeypot).not.toBeNull();
    expect(honeypot!.getAttribute("tabindex")).toBe("-1");
    await user.tab();
    expect(document.activeElement).not.toBe(honeypot);
  });

  it("radio arrow keys move and change the selection", async () => {
    const user = userEvent.setup();
    render(<ControlledHost document={stepHealth} />);
    const yes = screen.getByRole("radio", { name: "Yes" });
    const no = screen.getByRole("radio", { name: "No" });

    await user.click(yes);
    expect(isChecked(yes)).toBe(true);

    await user.keyboard("{ArrowDown}");
    expect(isChecked(no)).toBe(true);
    expect(isChecked(yes)).toBe(false);

    await user.keyboard("{ArrowUp}");
    expect(isChecked(yes)).toBe(true);
  });

  it("Space toggles a focused checkbox", async () => {
    const user = userEvent.setup();
    render(<ControlledHost document={stepHealth} />);
    const group = screen.getByRole("group", { name: /Do any of these conditions apply/ });
    const diabetes = within(group).getByRole("checkbox", { name: "Diabetes" });

    diabetes.focus();
    expect(document.activeElement).toBe(diabetes);

    await user.keyboard(" ");
    expect(isChecked(diabetes)).toBe(true);

    await user.keyboard(" ");
    expect(isChecked(diabetes)).toBe(false);
  });
});

describe("consent keyboard walkthrough", { timeout: 30_000 }, () => {
  it("Tab visits one box per agreement, each inside its own named group", async () => {
    const user = userEvent.setup();
    const { container } = render(<ControlledHost document={stepAgreements} />);

    const expected = [
      agreementBox(/Terms of service/),
      agreementBox(/Privacy notice/),
      screen.getByRole("radio", { name: "Yes, send me offers" }),
    ];

    for (const element of expected) {
      await user.tab();
      expect(document.activeElement).toBe(element);
    }

    const honeypot = container.querySelector('input[name="website"]');
    expect(honeypot).not.toBeNull();
    await user.tab();
    expect(document.activeElement).not.toBe(honeypot);
  });

  it("Space commits the agreement and pressing it again retracts it", async () => {
    const user = userEvent.setup();
    const posted: Array<unknown> = [];
    render(
      <ControlledHost
        document={stepAgreements}
        onChange={(name, value) => {
          if (name === "q_consent_terms") posted.push(value);
        }}
      />,
    );

    const terms = agreementBox(/Terms of service/);
    terms.focus();
    expect(document.activeElement).toBe(terms);

    await user.keyboard(" ");
    expect(isChecked(terms)).toBe(true);

    await user.keyboard(" ");
    expect(isChecked(terms)).toBe(false);
    expect(posted).toEqual([true, undefined]);
  });
});

describe("the standalone option from the keyboard", { timeout: 30_000 }, () => {
  it("Space clears both ways and leaves focus where it was", async () => {
    const user = userEvent.setup();
    render(<ControlledHost document={stepCover} />);
    const breakdown = screen.getByRole("checkbox", { name: "Breakdown" });
    const none = screen.getByRole("checkbox", { name: "None of these" });

    breakdown.focus();
    await user.keyboard(" ");
    expect(isChecked(breakdown)).toBe(true);

    none.focus();
    await user.keyboard(" ");
    expect(isChecked(none)).toBe(true);
    expect(isChecked(breakdown)).toBe(false);
    expect(document.activeElement).toBe(none);

    breakdown.focus();
    await user.keyboard(" ");
    expect(isChecked(breakdown)).toBe(true);
    expect(isChecked(none)).toBe(false);
    expect(document.activeElement).toBe(breakdown);
  });
});
