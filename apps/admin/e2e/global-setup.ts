import { chromium } from "@playwright/test";

import { HYDRATED_ATTRIBUTE } from "../lib/hydration.js";

import { retryOnFreshPage } from "./support/fresh-page-retry.js";
import { ADMIN_BASE_URL } from "./support/harness-config.js";

const WARM_BUDGET_MS = 180_000;
const HYDRATION_WAIT_MS = 30_000;

/**
 * Serves and hydrates the admin sign-in once before any spec runs. Under `next dev` the first
 * visit compiles the route and can reload the page it serves, which cost whichever spec ran first
 * its document mid-sign-in. A warm-up that cannot finish warns rather than failing a portal run.
 */
export default async function warmAdmin(): Promise<void> {
  const started = Date.now();
  const browser = await chromium.launch();
  try {
    const result = await retryOnFreshPage(
      () => browser.newPage({ baseURL: ADMIN_BASE_URL }),
      async (page) => {
        await page.goto("/sign-in");
        await page.waitForFunction(
          (attribute: string) => document.documentElement.hasAttribute(attribute),
          HYDRATED_ATTRIBUTE,
          { timeout: HYDRATION_WAIT_MS },
        );
      },
      WARM_BUDGET_MS,
    );
    if (result.ok) {
      process.stdout.write(
        `[playwright] admin sign-in warmed in ${String(Date.now() - started)}ms\n`,
      );
      return;
    }
    const reason =
      result.last instanceof Error ? result.last.message.split("\n")[0] : String(result.last);
    process.stdout.write(`[playwright] admin sign-in did not warm: ${reason ?? ""}\n`);
  } finally {
    await browser.close();
  }
}
