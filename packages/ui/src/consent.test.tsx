import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { computeAccessibleName } from "dom-accessibility-api";
import { describe, expect, it, vi } from "vitest";

import { A2UIStepRenderer, type A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import { NATIVE_FIELD_ANSWERED_PREFIX, NATIVE_FIELD_KIND_PREFIX } from "./native-submit.ts";
import { axeViolations } from "./test-support/a11y.ts";
import { loadGoldenForms } from "./test-support/golden.ts";

const consent = loadGoldenForms().find((f) => f.version === "v5" && f.form === "consent");
if (!consent) throw new Error("v5 consent golden not found");

const step: A2UIStepDocument = consent.compiled.documents[0];
const TERMS = "q_consent_terms";
const PRIVACY = "q_consent_privacy";
const NATIVE = { action: "/s/ses_abc/step", submitLabel: "Continue" } as const;

interface Options {
  readonly values?: Record<string, unknown>;
  readonly errors?: Record<string, string>;
  readonly native?: boolean;
}

function renderStep({ values, errors, native }: Options = {}) {
  return render(
    <A2UIStepRenderer
      document={step}
      values={(values ?? {}) as never}
      errors={errors ?? {}}
      onChange={noop}
      {...(native === true ? { nativeSubmit: NATIVE } : {})}
    />,
  );
}

function noop(): void {
  /* the controlled host owns the value; most cases only read the DOM */
}

function field(container: HTMLElement, name: string): HTMLElement {
  const wrapper = container.querySelector<HTMLElement>(`[data-qcms-field="${name}"]`);
  if (!wrapper) throw new Error(`no rendered field for ${name}`);
  return wrapper;
}

function box(container: HTMLElement, name: string): HTMLInputElement {
  const input = field(container, name).querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input) throw new Error(`no checkbox for ${name}`);
  return input;
}

function describedText(container: HTMLElement, element: Element, attribute: string): string {
  const ids = (element.getAttribute(attribute) ?? "").split(/\s+/).filter((id) => id !== "");
  return ids
    .map((id) => container.querySelector(`#${CSS.escape(id)}`)?.textContent?.trim() ?? "")
    .join(" ")
    .trim();
}

describe("the consent control is a named, described group holding one checkbox (ADR-36)", () => {
  it("names the group with the question label, through a legend", () => {
    const { container } = renderStep();
    const group = field(container, TERMS).querySelector("fieldset");
    expect(group).not.toBeNull();
    expect(group?.querySelector("legend")?.textContent).toContain("Terms of service");
    expect(computeAccessibleName(group!)).toBe("Terms of service");
  });

  it("describes the group with the question's help, on the group and not the box", () => {
    const { container } = renderStep();
    const group = field(container, TERMS).querySelector("fieldset")!;
    expect(describedText(container, group, "aria-describedby")).toBe(
      "These terms cover how we use your data and how long we keep it.",
    );
    expect(box(container, TERMS).getAttribute("aria-describedby")).toBeNull();
  });

  it("carries no description when the question has no help", () => {
    const { container } = renderStep();
    const group = field(container, PRIVACY).querySelector("fieldset")!;
    expect(group.hasAttribute("aria-describedby")).toBe(false);
  });

  it("labels the one checkbox with the agreement itself", () => {
    const { container } = renderStep();
    expect(field(container, TERMS).querySelectorAll('input[type="checkbox"]')).toHaveLength(1);
    expect(computeAccessibleName(box(container, TERMS))).toBe("I agree to the terms of service");
  });

  it("has zero axe violations, refused and not", async () => {
    const clean = renderStep();
    expect((await axeViolations(clean.container)).map((v) => v.id)).toEqual([]);
    const refused = renderStep({ errors: { [TERMS]: "You must agree to continue." } });
    expect((await axeViolations(refused.container)).map((v) => v.id)).toEqual([]);
  });
});

describe("the box is never pre-ticked", () => {
  it("renders unticked when the server holds nothing", () => {
    const { container } = renderStep();
    expect(box(container, TERMS).checked).toBe(false);
  });

  it("renders unticked with no scripting either", () => {
    const { container } = renderStep({ native: true });
    expect(box(container, TERMS).checked).toBe(false);
  });

  it("renders ticked only when the server already holds true", () => {
    const { container } = renderStep({ values: { [TERMS]: true } });
    expect(box(container, TERMS).checked).toBe(true);
    expect(box(container, PRIVACY).checked).toBe(false);
  });
});

describe("the refusal is associated with the checkbox", () => {
  it("marks the box invalid and points its description at the message", () => {
    const { container } = renderStep({ errors: { [TERMS]: "You must agree to continue." } });
    const input = box(container, TERMS);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(container, input, "aria-describedby")).toContain(
      "You must agree to continue.",
    );
  });

  it("leaves an unrefused consent box on the same step alone", () => {
    const { container } = renderStep({ errors: { [TERMS]: "You must agree to continue." } });
    expect(box(container, PRIVACY).getAttribute("aria-invalid")).not.toBe("true");
  });
});

describe("ticking commits, unticking clears", () => {
  it("commits true on change", async () => {
    const onChange = vi.fn();
    const { container } = render(
      <A2UIStepRenderer document={step} values={{}} onChange={onChange} />,
    );
    await userEvent.click(box(container, TERMS));
    expect(onChange).toHaveBeenCalledWith(TERMS, true);
  });

  it("clears to undefined on unticking, which the host posts as a retraction", async () => {
    const onChange = vi.fn();
    const { container } = render(
      <A2UIStepRenderer document={step} values={{ [TERMS]: true }} onChange={onChange} />,
    );
    await userEvent.click(box(container, TERMS));
    expect(onChange).toHaveBeenCalledWith(TERMS, undefined);
  });
});

describe("with no scripting", () => {
  it("tags the field as consent and posts the ticked box as true", () => {
    const { container } = renderStep({ values: { [TERMS]: true }, native: true });
    const posted = new FormData(container.querySelector("form")!);
    expect(posted.get(TERMS)).toBe("true");
    expect(posted.get(`${NATIVE_FIELD_KIND_PREFIX}${TERMS}`)).toBe("consent");
    expect(posted.get(`${NATIVE_FIELD_ANSWERED_PREFIX}${TERMS}`)).not.toBeNull();
  });

  it("posts the answered marker and no value once the respondent unticks", async () => {
    const { container } = renderStep({ values: { [TERMS]: true }, native: true });
    await userEvent.click(box(container, TERMS));
    const posted = new FormData(container.querySelector("form")!);
    expect(posted.get(TERMS)).toBeNull();
    expect(posted.get(`${NATIVE_FIELD_ANSWERED_PREFIX}${TERMS}`)).not.toBeNull();
  });

  it("posts no marker for a box the server has never held an answer for", () => {
    const { container } = renderStep({ native: true });
    const posted = new FormData(container.querySelector("form")!);
    expect(posted.get(TERMS)).toBeNull();
    expect(posted.get(`${NATIVE_FIELD_ANSWERED_PREFIX}${TERMS}`)).toBeNull();
  });

  // A native `required` would make an unticked box unsubmittable, so a respondent who
  // has agreed and then unticks could never post the retraction and the server, which is
  // the authority, would never report the refusal.
  it("says required to assistive technology without the native attribute", () => {
    const { container } = renderStep({ native: true });
    const input = box(container, TERMS);
    expect(input.hasAttribute("required")).toBe(false);
    expect(input.getAttribute("aria-required")).toBe("true");
  });

  // The browser reports a native-required unticked box as invalid before any attempt,
  // so a screen reader announced the error on arrival.
  it("says required the same way in the scripted render", () => {
    const { container } = renderStep();
    const input = box(container, TERMS);
    expect(input.hasAttribute("required")).toBe(false);
    expect(input.getAttribute("aria-required")).toBe("true");
  });
});

describe("an ordinary boolean on the same step keeps its radio group", () => {
  it("renders two radios and no checkbox", () => {
    renderStep();
    expect(screen.getByRole("radiogroup", { name: "May we send you offers?" })).toBeDefined();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  });
});
