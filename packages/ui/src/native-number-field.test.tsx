import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { A2UIStepRenderer, type A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import { NATIVE_FIELD_ANSWERED_PREFIX, NATIVE_FIELD_KIND_PREFIX } from "./native-submit.ts";
import { loadGoldenForms } from "./test-support/golden.ts";

// jsdom checks the markup contract; the browser suite owns actual validation behavior.

const kitchenSink = loadGoldenForms().find((f) => f.version === "v1" && f.form === "kitchen-sink");
if (!kitchenSink) throw new Error("v1 kitchen-sink golden not found");

const NUMBER_QUESTION = "q_accident_count";
const numberStep: A2UIStepDocument = kitchenSink.compiled.documents[1];

const NATIVE = { action: "/s/ses_abc/step", submitLabel: "Continue" } as const;

function renderNative(values?: Record<string, unknown>) {
  return render(
    <A2UIStepRenderer
      document={numberStep}
      values={(values ?? {}) as never}
      nativeSubmit={NATIVE}
    />,
  );
}

function postedFields(container: HTMLElement): HTMLInputElement[] {
  return [
    ...container.querySelectorAll<HTMLInputElement>(`input[name="${NUMBER_QUESTION}"]`),
  ].filter((input) => input.getAttribute("form") !== "");
}

function numberDocument(props: Readonly<Record<string, unknown>>): A2UIStepDocument {
  return {
    stepId: "stp_number",
    root: { type: "Form", children: [{ type: "NumberField", props }] },
  };
}

describe("the no-JS number control (issue #18)", () => {
  it("posts the number from exactly one native number input", () => {
    const { container } = renderNative();
    const fields = postedFields(container);
    expect(fields.length).toBe(1);
    expect(fields[0].type).toBe("number");
  });

  it("puts the name on the control the respondent types into", () => {
    const { container } = renderNative();
    const input = postedFields(container)[0];
    expect(input.type).not.toBe("hidden");
    expect(input.hasAttribute("hidden")).toBe(false);
    expect(input.disabled).toBe(false);
    expect(input.readOnly).toBe(false);
    expect(input.required).toBe(true);
    expect(
      container.querySelectorAll(`input[type="hidden"][name="${NUMBER_QUESTION}"]`).length,
    ).toBe(0);
  });

  it("carries the question's numeric bounds as native min/max", () => {
    const { container } = renderNative();
    const input = postedFields(container)[0];
    expect(input.getAttribute("min")).toBe("0");
    expect(input.getAttribute("max")).toBe("200");
  });

  it("carries the compiled integer granularity as step=1 (issues #151, #944)", () => {
    const { container } = renderNative();
    expect(postedFields(container)[0].getAttribute("step")).toBe("1");
  });

  it.each([
    { step: 0.01, attribute: "0.01" },
    { step: 0.000001, attribute: "0.000001" },
  ])("carries a compiled scale of $step as step=$attribute", ({ step, attribute }) => {
    const { container } = render(
      <A2UIStepRenderer
        document={numberDocument({ label: "Amount", name: "q_amount", step })}
        nativeSubmit={NATIVE}
      />,
    );
    expect(
      container.querySelector<HTMLInputElement>('input[name="q_amount"]')?.getAttribute("step"),
    ).toBe(attribute);
  });

  it("says step=any for a question carrying no scale, because HTML's default is 1", () => {
    // Missing HTML step means one; a question that admits fractions needs any.
    const { container } = render(
      <A2UIStepRenderer
        document={numberDocument({
          label: "Litres per 100 km",
          name: "q_consumption",
          minValue: 0,
          maxValue: 30,
        })}
        nativeSubmit={NATIVE}
      />,
    );
    const input = container.querySelector<HTMLInputElement>('input[name="q_consumption"]');
    expect(input?.getAttribute("step")).toBe("any");
  });

  it("is labelled by the question's own label, so the browser names it in the report", () => {
    const { container } = renderNative();
    const input = postedFields(container)[0];
    const label = container.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`);
    expect(label?.textContent).toContain("How many?");
  });

  it("names the question's description through aria-describedby", () => {
    const { container } = renderNative();
    const input = postedFields(container)[0];
    const describedBy = input.getAttribute("aria-describedby") ?? "";
    const described = describedBy
      .split(" ")
      .map((id) => container.querySelector(`#${CSS.escape(id)}`)?.textContent)
      .join(" ");
    expect(described).toContain("An average across the last 12 months");
  });

  it("seeds the stored answer as an uncontrolled default, so it re-posts unchanged", () => {
    const { container } = renderNative({ [NUMBER_QUESTION]: 3 });
    expect(postedFields(container)[0].value).toBe("3");
  });

  it("posts the seeded answer as plain digits, never an Intl-formatted string", () => {
    // A grouping separator would reach the BFF's `Number(...)` coercion as NaN.
    const { container } = renderNative({ [NUMBER_QUESTION]: 1234 });
    const posted = new FormData(container.querySelector("form")!);
    expect(posted.get(NUMBER_QUESTION)).toBe("1234");
  });

  it("still tags the field `number` for the BFF decoder, and marks an answered one", () => {
    const { container } = renderNative({ [NUMBER_QUESTION]: 3 });
    const kind = container.querySelector<HTMLInputElement>(
      `input[type="hidden"][name="${NATIVE_FIELD_KIND_PREFIX}${NUMBER_QUESTION}"]`,
    );
    expect(kind?.value).toBe("number");
    expect(
      container.querySelector(
        `input[type="hidden"][name="${NATIVE_FIELD_ANSWERED_PREFIX}${NUMBER_QUESTION}"]`,
      ),
    ).not.toBeNull();
  });

  it("posts an emptied answered field empty, so the marker reads as a clear", () => {
    const { container } = renderNative({ [NUMBER_QUESTION]: 3 });
    const input = postedFields(container)[0];
    input.value = "";
    const posted = new FormData(container.querySelector("form")!);
    expect(posted.get(NUMBER_QUESTION)).toBe("");
    expect(posted.get(`${NATIVE_FIELD_ANSWERED_PREFIX}${NUMBER_QUESTION}`)).not.toBeNull();
  });

  it("shows the API's refusal in the field's own error slot", () => {
    const { container } = render(
      <A2UIStepRenderer
        document={numberStep}
        errors={{ [NUMBER_QUESTION]: "Answer must be a whole number" }}
        nativeSubmit={NATIVE}
      />,
    );
    const input = postedFields(container)[0];
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby") ?? "";
    const described = describedBy
      .split(" ")
      .map((id) => container.querySelector(`#${CSS.escape(id)}`)?.textContent)
      .join(" ");
    expect(described).toContain("Answer must be a whole number");
  });

  it("leaves the scripted render alone: no native number input when JS drives the form", () => {
    const { container } = render(<A2UIStepRenderer document={numberStep} />);
    expect(container.querySelector('input[type="number"]')).toBeNull();
    const visible = container.querySelector<HTMLInputElement>('input[inputmode="numeric"]');
    expect(visible).not.toBeNull();
    expect(visible?.hasAttribute("name")).toBe(false);
    expect(
      container.querySelector(`input[type="hidden"][name="${NUMBER_QUESTION}"]`),
    ).not.toBeNull();
  });
});
