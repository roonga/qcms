import type { Page } from "@playwright/test";

export interface ScriptStarvation {
  /** How many script requests have been answered with an empty body so far. */
  readonly starvedCount: () => number;
  /**
   * Stop starving. Scripts requested after this resolve normally, so the caller can
   * re-navigate and get a page that genuinely hydrates.
   */
  readonly restore: () => void;
}

export interface ScriptHold {
  /** How many script requests are waiting, or have waited, on {@link ScriptHold.release}. */
  readonly heldCount: () => number;
  /** Lets every held script load, on the page that requested it. */
  readonly release: () => void;
}

/**
 * Hold every script request on `page` until {@link ScriptHold.release}, so the served
 * markup stays unhydrated for as long as a test needs to act on it. Install it BEFORE
 * the navigation.
 */
export async function holdScripts(page: Page): Promise<ScriptHold> {
  let held = 0;
  let release: () => void = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") {
      held += 1;
      await released;
    }
    await route.continue();
  });
  return { heldCount: () => held, release: () => release() };
}

/**
 * Answer every script request on `page` with an empty 200 until {@link
 * ScriptStarvation.restore} is called. Install it BEFORE the first navigation.
 */
export async function starveScripts(page: Page): Promise<ScriptStarvation> {
  let starving = true;
  let starved = 0;
  await page.route("**/*", async (route) => {
    if (starving && route.request().resourceType() === "script") {
      starved += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        headers: { "cache-control": "no-store" },
        body: "",
      });
      return;
    }
    await route.continue();
  });
  return {
    starvedCount: () => starved,
    restore: () => {
      starving = false;
    },
  };
}
