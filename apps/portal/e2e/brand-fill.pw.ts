// A brand fill is measured against its own label alone, so a light accent on a white page
// is the case that proves nothing else is drawn in it. The colour is replaced from outside
// the vendored styles, so only a real engine settles the cascade.

import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import type { Locator, Page } from "@playwright/test";
import { SHIPPED_THEMES } from "@roonga/qcms-ui/shipped-themes";

import { MODE_COOKIE } from "../lib/appearance.js";
import type { DerivedLook } from "./support/api-server.js";
import { readFixtures } from "./support/fixtures.js";
import { appearanceOf, publishAppearance } from "./support/form-appearance.js";
import { expect, test } from "./support/gates.js";
import { PORTAL_PORT } from "./support/harness-config.js";
import { waitForHydration } from "./support/hydration.js";
import {
  KS,
  answerNumber,
  checkOption,
  chooseFromSelect,
  chooseRadio,
  continueStep,
  enterDate,
  fillText,
} from "./support/kitchen-sink.js";

const ORIGIN = `http://localhost:${PORTAL_PORT}`;

interface Kernel {
  readonly contrastRatio: (a: string, b: string) => number;
}

/** The portal takes no kernel import, so the ratio comes through the API's copy, as the fixtures do. */
async function kernel(): Promise<Kernel> {
  const apiRequire = createRequire(new URL("../../api/package.json", import.meta.url));
  return (await import(pathToFileURL(apiRequire.resolve("@roonga/qcms-core")).href)) as Kernel;
}

/** Resolved against a probe, so a token and a painted edge are read in the same units. */
async function token(page: Page, name: string): Promise<string> {
  return page.evaluate((property) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${property})`;
    document.documentElement.append(probe);
    const painted = globalThis.getComputedStyle(probe).color;
    probe.remove();
    return painted;
  }, name);
}

async function paint(target: Locator, property: string): Promise<string> {
  return target
    .first()
    .evaluate(
      (element, declaration) => globalThis.getComputedStyle(element).getPropertyValue(declaration),
      property,
    );
}

/** Splits a computed `box-shadow` list on its commas, leaving those inside `rgb()` alone. */
function shadows(value: string): readonly string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      out.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim() !== "") out.push(current.trim());
  return out;
}

/**
 * The colour of the one shadow that paints: an opaque colour with a non-zero length. The
 * vendored ring is a `box-shadow`, so this is what a sighted keyboard user sees.
 */
async function paintedRing(target: Locator): Promise<string> {
  const value = await paint(target, "box-shadow");
  const painted = shadows(value).filter((shadow) => {
    const color = /^rgba?\([^)]*\)/u.exec(shadow)?.[0] ?? "";
    const channels = color.match(/[\d.]+/gu) ?? [];
    const transparent = channels.length === 4 && Number(channels[3]) === 0;
    const lengths = shadow.slice(color.length).trim().split(" ").map(Number.parseFloat);
    return color !== "" && !transparent && lengths.some((length) => length !== 0);
  });
  expect(painted, `one painted ring in "${value}"`).toHaveLength(1);
  return /^rgba?\([^)]*\)/u.exec(painted[0] ?? "")?.[0] ?? "";
}

function hexOf(rgb: string): string {
  const channels = (rgb.match(/[\d.]+/gu) ?? []).slice(0, 3).map(Number);
  expect(channels, `three channels in "${rgb}"`).toHaveLength(3);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

async function startOn(page: Page, look: DerivedLook, mode: "light" | "dark"): Promise<void> {
  const { formAppearance: fixtures } = readFixtures();
  const { formId, slug } = fixtures.kitchenSink;
  await publishAppearance(fixtures, formId, appearanceOf(look));
  await page.context().addCookies([{ name: MODE_COOKIE, value: mode, url: ORIGIN }]);
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/u);
  await expect(page.getByRole("textbox", { name: KS.fullName })).toBeVisible();
  await waitForHydration(page);
  // A colour mid-transition is neither value, and these readings are taken on the change.
  await page.addStyleTag({ content: "* { transition: none !important; }" });
}

for (const mode of ["light", "dark"] as const) {
  test(`a light brand fill reaches no edge or mark in ${mode}`, async ({ page }) => {
    await startOn(page, readFixtures().formAppearance.looks.butter, mode);

    const ring = await token(page, "--color-focus-ring");
    const brand = await token(page, "--color-primary");
    if (mode === "light") {
      expect(ring, "a light page darkens the ring, so a reading means something").not.toBe(brand);
    }
    const edges: Record<string, string> = {};
    const fills: Record<string, string> = {};

    const name = page.getByRole("textbox", { name: KS.fullName });
    await name.focus();
    edges["text field ring"] = await paintedRing(name);

    fills["button"] = await paint(page.getByTestId("primary-action"), "background-color");

    await fillText(page, KS.fullName, "Ada Lovelace");
    await enterDate(page, "05171990");
    await continueStep(page);
    await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();

    // A chosen radio: an unfilled box, so its edge and its dot both carry the mark.
    await chooseRadio(page, "Yes");
    const radio = page.locator('label[data-rac]:has(input[type="radio"])[data-selected]').first();
    await expect(radio).toBeVisible();
    edges["radio border"] = await paint(radio.locator("> div"), "border-top-color");
    edges["radio dot"] = await paint(radio.locator("> div > div"), "background-color");

    await answerNumber(page, "2");

    // A ticked checkbox: the fill stays brand, the edge takes the mark.
    await checkOption(page, "Windscreen");
    const ticked = page
      .locator('label[data-rac]:has(input[type="checkbox"])[data-selected]')
      .first();
    await expect(ticked).toBeVisible();
    edges["checkbox border"] = await paint(ticked.locator("> div"), "border-top-color");
    fills["checkbox"] = await paint(ticked.locator("> div"), "background-color");

    await continueStep(page);
    await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();

    // A select, closed under the pointer and then open on the row it holds.
    const trigger = page.locator('[data-qcms-field="q_body_type"] button[aria-haspopup="listbox"]');
    await trigger.hover();
    edges["select trigger border"] = await paint(trigger, "border-top-color");
    await chooseFromSelect(page, "q_body_type", "Wagon");
    await trigger.click();
    const chosen = page.locator('[role="option"][data-selected="true"]');
    await expect(chosen).toBeVisible();
    edges["select chosen option"] = await paint(chosen, "color");
    await page.keyboard.press("Escape");

    console.log(`brand fill in ${mode}`, JSON.stringify({ ring, brand, edges, fills }, null, 1));

    for (const [what, painted] of Object.entries(edges)) {
      expect(painted, `${what} in ${mode}`).toBe(ring);
    }
    for (const [what, painted] of Object.entries(fills)) {
      expect(painted, `the ${what} keeps the fill in ${mode}`).toBe(brand);
    }
  });
}

const plum = SHIPPED_THEMES.find((theme) => theme.key === "plum");

const RING_CASES = [
  {
    label: "a #fdd957 brand in light",
    mode: "light",
    look: () => readFixtures().formAppearance.looks.butter,
  },
  {
    label: "the shipped Plum theme in dark",
    mode: "dark",
    look: (): DerivedLook => ({ palettes: plum?.palettes ?? {}, face: "system", pageTint: false }),
  },
] as const;

for (const { label, mode, look } of RING_CASES) {
  test(`the painted focus ring of a text field, text area and number field holds 3:1 with ${label}`, async ({
    page,
  }) => {
    expect(plum, "Plum is still a shipped theme").toBeDefined();
    const { contrastRatio } = await kernel();
    await startOn(page, look(), mode);

    const background = hexOf(await token(page, "--color-background"));
    const surface = hexOf(await token(page, "--color-surface"));
    const brand = hexOf(await token(page, "--color-primary"));
    const rings: Record<string, string> = {};

    const name = page.getByRole("textbox", { name: KS.fullName });
    await name.focus();
    rings["text field"] = hexOf(await paintedRing(name));

    await fillText(page, KS.fullName, "Ada Lovelace");
    await enterDate(page, "05171990");
    await continueStep(page);
    await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();

    await chooseRadio(page, "Yes");
    const count = page.getByRole("textbox", { name: KS.count });
    await count.focus();
    rings["number field"] = hexOf(
      await paintedRing(page.locator('[role="group"][data-rac]:focus-within')),
    );

    await checkOption(page, "Windscreen");
    const detail = page.getByRole("textbox", { name: KS.extraDetail });
    await expect(detail).toBeVisible();
    await detail.focus();
    rings["text area"] = hexOf(await paintedRing(detail));

    console.log(`focus rings, ${label}`, JSON.stringify({ background, surface, brand, rings }));

    for (const [what, ring] of Object.entries(rings)) {
      for (const [against, field] of [
        ["page", background],
        ["card", surface],
      ] as const) {
        const ratio = contrastRatio(ring, field);
        expect(ratio, `${what} ring ${ring} on the ${against} ${field}`).toBeGreaterThanOrEqual(3);
      }
    }
    expect(
      Math.min(contrastRatio(brand, background), contrastRatio(brand, surface)),
      "the brand colour itself would fail, so the passing ring is not it",
    ).toBeLessThan(3);
  });
}
