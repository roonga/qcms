import { expect, type Page } from "@playwright/test";

import { waitForHydration } from "./hydration.js";

/** Open the rail where it has collapsed into its disclosure, so a row in it can be pressed. */
export async function revealRail(page: Page): Promise<void> {
  // All rail-driven interactions inherit this hydration wait, including screens without a disclosure.
  await waitForHydration(page);
  const disclosure = page.locator("details.qcms-rail__disclosure");
  if ((await disclosure.count()) === 0) return;
  // The server starts the rail open; wait for the viewport decision before trusting its open state.
  await expect(disclosure).toHaveAttribute("data-ready", "");
  if ((await disclosure.getAttribute("open")) !== null) return;
  await page.locator("summary.qcms-rail__summary").click();
  await expect(disclosure).toHaveAttribute("open", "");
}
