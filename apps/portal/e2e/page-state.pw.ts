import type { Page } from "@playwright/test";

import { readFixtures } from "./support/fixtures.js";
import {
  FORM_HEADING,
  chooseAccident,
  progressIndicator,
  startAnonymousFlow,
} from "./support/flow.js";
import { expect, test } from "./support/gates.js";
import { HARNESS_BRAND_NAME } from "./support/harness-config.js";
import { waitForHydration } from "./support/hydration.js";
import {
  KS,
  chooseRadio,
  continueStep,
  enterDate,
  fillText,
  startKitchenSink,
} from "./support/kitchen-sink.js";

const BRAND = HARNESS_BRAND_NAME;
/** What the header names after the brand, and so what the title's trailing segment is. */
const KITCHEN_SINK = `${HARNESS_BRAND_NAME} - Kitchen sink`;

async function walkToDrivingHistory(page: Page, slug: string): Promise<void> {
  await startKitchenSink(page, slug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
}

test("the indicator is not a live region, and a Continue speaks one sentence", async ({ page }) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const progress = progressIndicator(page);
  await expect(progress).toHaveText("Step 1 of 3");
  await expect(progress).not.toHaveAttribute("aria-live");

  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);

  await expect(progress).toHaveText("Step 2 of 3");
  await expect(page.getByTestId("flow-announcer")).toHaveText("Step 2 of 3: Driving history");
});

test("an answer that changes the step count says the new total", async ({ page }) => {
  const { railNoneSlug } = readFixtures();
  await walkToDrivingHistory(page, railNoneSlug);
  const announcer = page.getByTestId("flow-announcer");
  await expect(announcer).toHaveText("Step 2 of 2: Driving history");

  await chooseRadio(page, "No");
  await expect(announcer).toHaveText("This form now has 3 steps.");

  await chooseRadio(page, "Yes");
  await expect(announcer).toHaveText("1 question was added below. This form now has 2 steps.");
});

test("the title names the step and moves with it, and the completion screen has its own", async ({
  page,
}) => {
  const { kitchenSinkSlug, slug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await expect(page).toHaveTitle(`About you - Step 1 of 3 - ${KITCHEN_SINK}`);

  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await expect(page).toHaveTitle(`Driving history - Step 2 of 3 - ${KITCHEN_SINK}`);

  await page.reload();
  await expect(page).toHaveTitle(`Driving history - Step 2 of 3 - ${KITCHEN_SINK}`);

  await startAnonymousFlow(page, slug);
  await chooseAccident(page, "No");
  await page.getByTestId("primary-action").click();
  await page.waitForURL(/\/done/);
  await expect(page).toHaveTitle(
    `Thank you, your responses were received - ${BRAND} - ${FORM_HEADING}`,
  );
});

test("the entry page keeps the brand's title, and a closed form's screen names itself", async ({
  page,
}) => {
  const { slug } = readFixtures();
  await page.goto(`/f/${slug}`);
  await expect(page).toHaveTitle(BRAND);

  await page.goto(`/f/${slug}?state=closed`);
  await expect(page).toHaveTitle(`This form is not accepting responses - ${BRAND}`);
  await page.goto(`/f/${slug}?state=constructor`);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("the Appearance panel closes on Escape, on a press outside it and when focus leaves", async ({
  page,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const disclosure = page.getByTestId("appearance");
  const summary = page.locator('[data-testid="appearance"] > summary');

  await summary.click();
  await expect(disclosure).toHaveJSProperty("open", true);
  await page.keyboard.press("Escape");
  await expect(disclosure).toHaveJSProperty("open", false);
  await expect(summary).toBeFocused();

  await summary.click();
  await expect(disclosure).toHaveJSProperty("open", true);
  const viewport = page.viewportSize() ?? { width: 390, height: 844 };
  await page.mouse.click(4, viewport.height - 4);
  await expect(disclosure).toHaveJSProperty("open", false);

  await summary.click();
  await expect(disclosure).toHaveJSProperty("open", true);
  await page.locator('[data-testid="appearance-textSize"] input[value="100"]').focus();
  await page.keyboard.press("Tab");
  await expect(disclosure).toHaveJSProperty("open", false);
});

test("an address that is no page gets the branded 404, naming no environment", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 404, url: /\/test\/f\/sample-library$/ });
  const response = await page.goto("/test/f/sample-library");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page could not be found" })).toBeVisible();
  await expect(page.getByTestId("brand-mark")).toHaveText(BRAND);
  await expect(page).toHaveTitle(`This page could not be found - ${BRAND}`);
  await waitForHydration(page);
  expect(await page.locator("body").innerText()).not.toMatch(/\btest\b/i);
});
