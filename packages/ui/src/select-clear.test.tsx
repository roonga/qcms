import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { A2UIStepRenderer, type A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import type { A2UIAnswerValue, A2UIValues } from "./field-context.tsx";
import { DEFAULT_RENDERER_MESSAGES } from "./renderer-messages.ts";
import { axeViolations } from "./test-support/a11y.ts";
import { SELECT_STEP } from "./test-support/select-step.ts";

const NAME = "q_country";

function selectStep(isRequired: boolean): A2UIStepDocument {
  return JSON.parse(
    JSON.stringify(SELECT_STEP).replace('"isRequired":true', `"isRequired":${String(isRequired)}`),
  ) as A2UIStepDocument;
}

function Host({
  document,
  initial,
  onChange,
}: {
  readonly document: A2UIStepDocument;
  readonly initial: A2UIValues;
  readonly onChange: (name: string, value: A2UIAnswerValue | undefined) => void;
}) {
  const [values, setValues] = useState<A2UIValues>(initial);
  return (
    <A2UIStepRenderer
      document={document}
      values={values}
      onChange={(name, value) => {
        setValues((current) => ({ ...current, [name]: value }));
        onChange(name, value);
      }}
    />
  );
}

describe("clearing a single-choice Select with scripting", () => {
  it("offers Clear only on an answered optional question", () => {
    const optional = render(<Host document={selectStep(false)} initial={{}} onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Clear answer/u })).toBeNull();
    optional.unmount();

    const required = render(
      <Host document={selectStep(true)} initial={{ [NAME]: "opt_nz" }} onChange={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: /Clear answer/u })).toBeNull();
    required.unmount();

    render(<Host document={selectStep(false)} initial={{ [NAME]: "opt_nz" }} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Clear answer: Country" })).toBeDefined();
  });

  it("offers no Clear on a disabled question, answered or not", () => {
    const disabled = JSON.parse(
      JSON.stringify(SELECT_STEP).replace(
        '"isRequired":true',
        '"isRequired":false,"isDisabled":true',
      ),
    ) as A2UIStepDocument;
    render(<Host document={disabled} initial={{ [NAME]: "opt_nz" }} onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Clear answer/u })).toBeNull();
  });

  it("reports absence, shows the placeholder and moves focus to the trigger", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <Host document={selectStep(false)} initial={{ [NAME]: "opt_nz" }} onChange={onChange} />,
    );
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Clear answer: Country" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(NAME, undefined);
    const trigger = container.querySelector<HTMLElement>("button[aria-haspopup]");
    expect(trigger?.textContent).toContain(DEFAULT_RENDERER_MESSAGES.selectPlaceholder);
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
    expect(screen.queryByRole("button", { name: /Clear answer/u })).toBeNull();
  });

  it("is reachable and pressable from the keyboard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Host document={selectStep(false)} initial={{ [NAME]: "opt_nz" }} onChange={onChange} />,
    );
    const clear = screen.getByRole("button", { name: "Clear answer: Country" });
    clear.focus();
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith(NAME, undefined);
  });
});

describe("the Select placeholder", () => {
  it("comes from the host catalog in both renderings", () => {
    const messages = { selectPlaceholder: "Choose one" };
    const scripted = render(<A2UIStepRenderer document={selectStep(false)} messages={messages} />);
    expect(scripted.container.querySelector("button[aria-haspopup]")?.textContent).toContain(
      "Choose one",
    );
    scripted.unmount();

    const native = render(
      <A2UIStepRenderer
        document={selectStep(false)}
        messages={messages}
        nativeSubmit={{ action: "/s/ses_1/step", submitLabel: "Continue" }}
      />,
    );
    const empty = native.container.querySelector<HTMLOptionElement>('select option[value=""]');
    expect(empty?.textContent).toBe("Choose one");
  });

  it("falls back to the package's English wording", () => {
    const { container } = render(
      <A2UIStepRenderer
        document={selectStep(false)}
        nativeSubmit={{ action: "/s/ses_1/step", submitLabel: "Continue" }}
      />,
    );
    expect(container.querySelector('select option[value=""]')?.textContent).toBe(
      DEFAULT_RENDERER_MESSAGES.selectPlaceholder,
    );
  });
});
