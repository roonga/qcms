// A brand fill is measured against its own label alone, so a light accent on a white page
// is the case that proves nothing else is drawn in it. The colour is replaced from outside
// the vendored styles, so only a real engine settles the cascade.

import type { Locator, Page } from "@playwright/test";

import { MODE_COOKIE } from "../lib/appearance.js";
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

for (const mode of ["light", "dark"] as const) {
  test(`a light brand fill reaches no edge or mark in ${mode}`, async ({ page }) => {
    const { formAppearance: fixtures } = readFixtures();
    const { formId, slug } = fixtures.kitchenSink;
    await publishAppearance(fixtures, formId, appearanceOf(fixtures.looks.butter));
    await page.context().addCookies([{ name: MODE_COOKIE, value: mode, url: ORIGIN }]);
    await page.goto(`/f/${slug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/u);
    await expect(page.getByRole("textbox", { name: KS.fullName })).toBeVisible();
    await waitForHydration(page);
    // A colour mid-transition is neither value, and these readings are taken on the change.
    await page.addStyleTag({ content: "* { transition: none !important; }" });

    const ring = await token(page, "--color-focus-ring");
    const brand = await token(page, "--color-primary");
    if (mode === "light") {
      expect(ring, "a light page darkens the ring, so a reading means something").not.toBe(brand);
    }
    const edges: Record<string, string> = {};
    const fills: Record<string, string> = {};

    const name = page.getByRole("textbox", { name: KS.fullName });
    await name.focus();
    edges["text field outline"] = await paint(name, "outline-color");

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
