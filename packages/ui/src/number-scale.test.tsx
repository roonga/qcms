import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { A2UIStepRenderer, type A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import type { A2UIValues } from "./field-context.tsx";
import { loadGoldenForms } from "./test-support/golden.ts";
import { ControlledHost, useChanges } from "./test-support/host.tsx";

// The compiled document says `step` and nothing else about a number's scale, so the
// format the respondent reads and types in is derived from it.

function scaledStep(step: number): A2UIStepDocument {
  return {
    stepId: "stp_amount",
    root: {
      type: "Form",
      children: [{ type: "NumberField", props: { label: "Amount", name: "q_amount", step } }],
    },
  };
}

function displayed(name = "Amount"): string {
  return screen.getByRole<HTMLInputElement>("textbox", { name }).value;
}

function renderSeeded(document: A2UIStepDocument, values: A2UIValues, locale?: string): void {
  render(<A2UIStepRenderer document={document} values={values} {...(locale ? { locale } : {})} />);
}

describe("a scaled number field shows the whole scale", () => {
  it("shows two decimal places where react-aria's default would have shown three", () => {
    renderSeeded(scaledStep(0.01), { q_amount: 1234.56 });
    expect(displayed()).toBe("1,234.56");
  });

  it("shows four decimals where the scale allows, which the Intl default truncates to three", () => {
    renderSeeded(scaledStep(0.0001), { q_amount: 0.1234 });
    expect(displayed()).toBe("0.1234");
  });

  it("shows the deepest scale a question may carry", () => {
    renderSeeded(scaledStep(0.000001), { q_amount: 0.123456 });
    expect(displayed()).toBe("0.123456");
  });

  it("shows a value as typed rather than padded to the scale", () => {
    renderSeeded(scaledStep(0.01), { q_amount: 12.5 });
    expect(displayed()).toBe("12.5");
  });

  it("keeps a whole-number question free of fraction digits", () => {
    renderSeeded(scaledStep(1), { q_amount: 12 });
    expect(displayed()).toBe("12");
  });

  it("formats in the configured locale", () => {
    renderSeeded(scaledStep(0.01), { q_amount: 1234.56 }, "de-DE");
    expect(displayed()).toBe("1.234,56");
  });

  it("parses what the configured locale writes, back to a canonical number", async () => {
    const user = userEvent.setup();
    const changes = useChanges();
    render(
      <ControlledHost document={scaledStep(0.01)} onChange={changes.onChange} locale="de-DE" />,
    );
    await user.type(screen.getByRole("textbox", { name: "Amount" }), "12,34");
    await user.tab();
    expect(String(changes.latest("q_amount"))).toBe("12.34");
  });

  it("renders the corpus form's two-place question from the step its document carries", () => {
    const corpus = loadGoldenForms().find((f) => f.version === "v5" && f.form === "decimal-places");
    if (!corpus) throw new Error("decimal-places v5 golden not found");
    const [document] = corpus.compiled.documents;
    renderSeeded(document, { q_dp_amount: 1250.4 });
    expect(displayed("Amount payable, in dollars")).toBe("1,250.4");
  });
});

describe("a comma typed where the decimal point is a full stop", () => {
  const COMMA = "Use a full stop for the decimal point";

  it("is refused with its own message, never committed as a different number", async () => {
    const user = userEvent.setup();
    const changes = useChanges();
    render(<ControlledHost document={scaledStep(0.01)} onChange={changes.onChange} />);
    await user.type(screen.getByRole("textbox", { name: "Amount" }), "12,5");
    await user.tab();
    expect(changes.record.has("q_amount")).toBe(false);
    expect(screen.getByText(COMMA)).toBeTruthy();
  });

  it("clears the message once the respondent types a full stop", async () => {
    const user = userEvent.setup();
    const changes = useChanges();
    render(<ControlledHost document={scaledStep(0.01)} onChange={changes.onChange} />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    await user.type(input, "12,5");
    await user.tab();
    await user.clear(input);
    await user.type(input, "12.5");
    await user.tab();
    expect(changes.latest("q_amount")).toBe(12.5);
    expect(screen.queryByText(COMMA)).toBeNull();
  });

  it("refuses a comma pasted over the displayed value", async () => {
    const user = userEvent.setup();
    const changes = useChanges();
    render(<ControlledHost document={scaledStep(0.01)} onChange={changes.onChange} />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    await user.type(input, "1234");
    await user.tab();
    expect(displayed()).toBe("1,234");
    await user.tripleClick(input);
    await user.paste("2,5");
    await user.tab();
    expect(changes.latest("q_amount")).toBe(1234);
    expect(screen.getByText(COMMA)).toBeTruthy();
  });

  it("refuses a displayed separator left as a decimal comma by deleting the digits after it", async () => {
    const user = userEvent.setup();
    const changes = useChanges();
    render(<ControlledHost document={scaledStep(0.01)} onChange={changes.onChange} />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    await user.type(input, "1234");
    await user.tab();
    await user.click(input);
    await user.keyboard("{End}{Backspace}{Backspace}{Backspace}5");
    expect(displayed()).toBe("1,5");
    await user.tab();
    expect(changes.latest("q_amount")).toBe(1234);
    expect(screen.getByText(COMMA)).toBeTruthy();
  });

  it("accepts commas that group the digits before a full stop", async () => {
    const user = userEvent.setup();
    const changes = useChanges();
    render(<ControlledHost document={scaledStep(0.01)} onChange={changes.onChange} />);
    await user.type(screen.getByRole("textbox", { name: "Amount" }), "1,234.5");
    await user.tab();
    expect(changes.latest("q_amount")).toBe(1234.5);
    expect(screen.queryByText(COMMA)).toBeNull();
  });

  it("lets the group separator the field displays itself pass", async () => {
    const user = userEvent.setup();
    const changes = useChanges();
    render(<ControlledHost document={scaledStep(1)} onChange={changes.onChange} />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    await user.type(input, "1234");
    await user.tab();
    expect(displayed()).toBe("1,234");
    await user.type(input, "5");
    await user.tab();
    expect(changes.latest("q_amount")).toBe(12_345);
    expect(screen.queryByText(COMMA)).toBeNull();
  });
});
