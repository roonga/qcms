// The colour is replaced from outside the vendored styles, so what can go wrong is a
// selector that does not fit the rendered markup: these read the real sheet and the real
// controls. jsdom expands no `border-color` and drops `@layer`, hence the shapes.

import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { Radio, RadioGroup } from "./components/a2ui/radio/index.ts";
import * as kit from "./kit.ts";

const THEME_CSS = readFileSync(join(import.meta.dirname, "theme.css"), "utf8");
const COMPONENTS_CSS = readFileSync(join(import.meta.dirname, "theme-components.css"), "utf8");

const SECTION_START = "A brand fill is measured against its own label";
const SECTION_END = "Steps the existing palette's edges up";

interface Rule {
  readonly selector: string;
  readonly body: string;
}

/** Scanned rather than matched: every pattern for a comment or a block backtracks. */
function withoutComments(css: string): string {
  let rest = css;
  let out = "";
  for (;;) {
    const open = rest.indexOf("/*");
    if (open === -1) return out + rest;
    const close = rest.indexOf("*/", open + 2);
    out += rest.slice(0, open);
    if (close === -1) return out;
    rest = rest.slice(close + 2);
  }
}

function scanRules(css: string): readonly Rule[] {
  const found: Rule[] = [];
  let at = 0;
  for (;;) {
    const open = css.indexOf("{", at);
    const close = css.indexOf("}", open + 1);
    if (open === -1 || close === -1) return found;
    found.push({
      selector: css.slice(at, open).trim(),
      body: css.slice(open + 1, close).trim(),
    });
    at = close + 1;
  }
}

/** Lifts the rules a guard holds out of it, so the scan reads them and not the guard. */
function insideGuard(css: string): string {
  const at = css.indexOf("@media");
  if (at === -1) return css;
  const open = css.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(0, at) + css.slice(open + 1, i) + css.slice(i + 1);
    }
  }
  return css;
}

/** The rules of the one section, as selector and declaration-block pairs. */
function sectionRules(): readonly Rule[] {
  const start = COMPONENTS_CSS.lastIndexOf("/*", COMPONENTS_CSS.indexOf(SECTION_START));
  const end = COMPONENTS_CSS.indexOf(SECTION_END);
  expect(start, "the brand-fill section is in theme-components.css").toBeGreaterThan(-1);
  expect(end, "and the next section still follows it").toBeGreaterThan(start);
  return scanRules(insideGuard(withoutComments(COMPONENTS_CSS.slice(start, end))));
}

/** The platform palette replaces every colour, so nothing here may outrank it. */
function guardedSection(): string {
  const start = COMPONENTS_CSS.indexOf(SECTION_START);
  const end = COMPONENTS_CSS.indexOf(SECTION_END);
  return COMPONENTS_CSS.slice(start, end);
}

/** Whether a rule of the section that names the token reaches this element. */
function ringReaches(element: Element, property: string): boolean {
  const wanted = `${property}: var(--color-focus-ring)`;
  return sectionRules()
    .filter((rule) => rule.body.split(";").some((part) => part.trim() === wanted))
    .some((rule) => element.matches(rule.selector));
}

function declared(element: Element, property: string): string {
  return globalThis.getComputedStyle(element).getPropertyValue(property).trim();
}

function loadSheets(): void {
  document.documentElement.setAttribute("data-qcms-theme-scope", "");
  document.head.innerHTML = [THEME_CSS, COMPONENTS_CSS.replace(/@theme\s*\{[^}]*\}/u, "")]
    .map((sheet) => `<style>${sheet}</style>`)
    .join("");
}

afterEach(() => {
  document.head.innerHTML = "";
  document.documentElement.removeAttribute("data-qcms-theme-scope");
});

describe("nothing but a fill is drawn in the brand colour", () => {
  it("hands every colour back under forced colours", () => {
    const section = guardedSection();
    expect(section).toContain("@media not (forced-colors: active)");
    const guard = section.indexOf("@media not (forced-colors: active)");
    for (const declaration of ["outline-color", "border-color", "background-color", "color"]) {
      const first = section.indexOf(`${declaration}: var(--color-focus-ring)`);
      if (first === -1) continue;
      expect(first, `${declaration} is inside the guard`).toBeGreaterThan(guard);
    }
  });

  it("names the two tokens apart, so the swap is a visible one", () => {
    loadSheets();
    const root = globalThis.getComputedStyle(document.documentElement);
    const ring = root.getPropertyValue("--color-focus-ring").trim();
    const brand = root.getPropertyValue("--color-primary").trim();
    expect(ring).not.toBe("");
    expect(ring).not.toBe(brand);
    expect(sectionRules().length, "the section still holds its rules").toBeGreaterThan(5);
  });

  it("rings a focused text field, text area and number field in the ring colour", async () => {
    loadSheets();
    const { container } = render(
      <>
        <kit.TextField label="Name" name="name" />
        <kit.TextArea label="Notes" name="notes" />
        <kit.NumberField label="Count" name="count" />
      </>,
    );
    const text = container.querySelector("input:not([inputmode])") as HTMLElement;
    const area = container.querySelector("textarea") as HTMLElement;
    const group = container.querySelector('[role="group"][data-rac]') as HTMLElement;
    const number = group.querySelector("input") as HTMLElement;

    // What the vendored controls paint with: a ring in the brand colour, and no outline.
    for (const control of [text, area]) {
      expect(control.className).toContain("focus:ring-(--color-primary)");
      expect(control.className).toContain("focus:outline-none");
    }
    expect(group.className).toContain("focus-within:ring-(--color-primary)");

    for (const [what, control, ringed] of [
      ["text field", text, text],
      ["text area", area, area],
      ["number field", number, group],
    ] as const) {
      expect(ringReaches(ringed, "--tw-ring-color"), `${what} at rest`).toBe(false);
      await userEvent.click(control);
      expect(ringReaches(ringed, "--tw-ring-color"), `${what} while focused`).toBe(true);
    }
  });

  it("leaves an invalid text field on its danger ring", async () => {
    loadSheets();
    const { container } = render(<kit.TextField label="Name" name="name" isInvalid />);
    const input = container.querySelector("input") as HTMLElement;
    await userEvent.click(input);
    expect(input.className).toContain("aria-[invalid]:focus:ring-(--color-danger)");
    expect(ringReaches(input, "--tw-ring-color")).toBe(false);
  });

  it("edges a ticked checkbox in the ring colour and leaves its fill alone", async () => {
    loadSheets();
    const { container } = render(<kit.Checkbox label="Required" name="required" />);
    await userEvent.click(container.querySelector("label") as HTMLElement);

    const label = container.querySelector("label[data-rac][data-selected]");
    expect(label, "react-aria marks the ticked box on its label root").not.toBeNull();
    const indicator = label?.querySelector(":scope > div") as HTMLElement;
    expect(ringReaches(indicator, "border-color")).toBe(true);
    // The fill is the vendored utility's, and no rule of the section names it.
    expect(indicator.className).toContain("bg-(--color-primary)");
    expect(ringReaches(indicator, "background-color")).toBe(false);
  });

  it("edges a chosen radio and draws its dot in the ring colour, there being no fill", async () => {
    loadSheets();
    const { container } = render(
      <RadioGroup label="Cover" name="cover">
        <Radio label="Yes" value="yes" />
      </RadioGroup>,
    );
    await userEvent.click(container.querySelector("label") as HTMLElement);

    const label = container.querySelector("label[data-rac][data-selected]");
    expect(label, "react-aria marks the chosen radio on its label root").not.toBeNull();
    const indicator = label?.querySelector(":scope > div") as HTMLElement;
    const dot = indicator.querySelector("div") as HTMLElement;
    expect(ringReaches(indicator, "border-color")).toBe(true);
    expect(ringReaches(dot, "background-color")).toBe(true);
  });

  it("leaves an unticked box and an invalid one on their own edges", () => {
    loadSheets();
    const { container } = render(<kit.Checkbox label="Required" name="required" isInvalid />);
    const indicator = container.querySelector("label[data-rac] > div") as HTMLElement;
    expect(ringReaches(indicator, "border-color")).toBe(false);
  });

  it("draws a breadcrumb link, which is not a fill, in the ring colour", () => {
    loadSheets();
    const { container } = render(
      <kit.Breadcrumb
        ariaLabel="Breadcrumb"
        items={[
          { id: "forms", label: "Forms" },
          { id: "builder", label: "Builder" },
        ]}
      />,
    );
    // Without an address react-aria renders the link as a span carrying the link role.
    const links = [...container.querySelectorAll(':is(a, [role="link"])[data-rac]')];
    const rest = links.filter((link) => !link.hasAttribute("data-current"));
    const current = links.filter((link) => link.hasAttribute("data-current"));
    expect(rest.length, "a trail with one link left to follow").toBeGreaterThan(0);
    expect(current.length, "and the page it ends on").toBeGreaterThan(0);
    for (const link of rest) expect(ringReaches(link, "color")).toBe(true);
    // The page a trail ends on is not a link to follow and keeps the vendored colour.
    for (const link of current) expect(ringReaches(link, "color")).toBe(false);
  });

  it("draws text asked for in the brand colour in the ring colour instead", () => {
    loadSheets();
    const { container } = render(<kit.Text color="primary">Read the notes.</kit.Text>);
    expect(ringReaches(container.firstElementChild as HTMLElement, "color")).toBe(true);
  });

  it("gives a dialog description a block box, so the margin it carries applies", async () => {
    loadSheets();
    render(<kit.Dialog triggerLabel="Open" title="Confirm" description="Are you sure?" />);
    await userEvent.click(document.querySelector("button") as HTMLElement);

    const description = document.querySelector(
      ':is([role="dialog"], [role="alertdialog"]) [slot="description"]',
    ) as HTMLElement;
    expect(description, "the vendored dialog renders its description in a slot").not.toBeNull();
    expect(declared(description, "display")).toBe("block");
    expect(description.className, "the margin it has carried all along").toContain("mb-4");
  });

  it("reaches a date field only while it holds focus", () => {
    loadSheets();
    const { container } = render(<kit.DatePicker label="Earliest" name="min" />);
    const group = container.querySelector('[role="group"][data-rac]') as HTMLElement;
    expect(group, "the date field renders its segments in a group").not.toBeNull();
    group.setAttribute("data-focused", "true");
    expect(ringReaches(group, "border-color")).toBe(true);
    group.removeAttribute("data-focused");
    expect(ringReaches(group, "border-color")).toBe(false);
  });
});
