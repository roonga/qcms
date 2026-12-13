import { chromium } from "@playwright/test";

import { HYDRATED_ATTRIBUTE } from "../lib/hydration.js";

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
  let last: unknown;
  try {
    const page = await browser.newPage({ baseURL: ADMIN_BASE_URL });
    while (Date.now() - started < WARM_BUDGET_MS) {
      try {
        await page.goto("/sign-in");
        await page.waitForFunction(
          (attribute: string) => document.documentElement.hasAttribute(attribute),
          HYDRATED_ATTRIBUTE,
          { timeout: HYDRATION_WAIT_MS },
        );
        process.stdout.write(
          `[playwright] admin sign-in warmed in ${String(Date.now() - started)}ms\n`,
        );
        return;
      } catch (error) {
        last = error;
      }
    }
  } finally {
    await browser.close();
  }
  const reason = last instanceof Error ? last.message.split("\n")[0] : String(last);
  process.stdout.write(`[playwright] admin sign-in did not warm: ${reason ?? ""}\n`);
}
