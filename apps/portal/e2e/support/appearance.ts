import { expect, type Page } from "@playwright/test";

import { waitForHydration } from "./hydration.js";

/**
 * Opens the Appearance panel on a scripted page, once hydrated so its handlers are attached.
 * `no-js-appearance.pw.ts` keeps a copy without the wait: its pages never hydrate.
 */
export async function openAppearance(page: Page): Promise<void> {
  await waitForHydration(page);
  const disclosure = page.getByTestId("appearance");
  if (!(await disclosure.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await page.locator('[data-testid="appearance"] > summary').click();
  }
  await expect(disclosure).toHaveJSProperty("open", true);
  await expect(page.getByTestId("appearance-mode")).toBeVisible();
}
