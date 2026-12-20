import type { Page } from "@playwright/test";

import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import { fillNativeDate, pressSubmit, stepSubmit, submitStep } from "./support/no-js.js";

// The whole-step POST path: the same refusal, with the message carried back on the
// context cookie and resolved against the step document the re-render holds (ADR-47).

test.use({ javaScriptEnabled: false });

const AUTHORED_END = "The end date must be on or after the start date.";
const DEFAULT_SPEND = "This must be no more than Budget.";
const SUMMARY_TITLE = "Please fix the following before continuing";

async function startWithoutJs(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("heading", { name: "When cover starts" })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

async function fillTo(
  page: Page,
  dates: { readonly start: string; readonly end: string },
  amounts: { readonly budget: string; readonly spend: string },
): Promise<void> {
  await fillNativeDate(page, "q_cc_start", dates.start);
  await submitStep(page);

  await expect(page.getByRole("heading", { name: "When cover ends" })).toBeVisible();
  await fillNativeDate(page, "q_cc_end", dates.end);
  await page.locator('input[name="q_cc_budget"]').fill(amounts.budget);
  await page.locator('input[name="q_cc_spend"]').fill(amounts.spend);
  await submitStep(page);

  await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();
  await expect(stepSubmit(page)).toHaveText("Submit");
}

test("a JS-disabled respondent is sent back to the end date's step with the author's message", async ({
  page,
}) => {
  const { comparisonsSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startWithoutJs(page, comparisonsSlug);

    await fillTo(page, { start: "2026-03-01", end: "2026-02-01" }, { budget: "100", spend: "50" });
    await submitStep(page);

    await expect(page.getByRole("heading", { name: "When cover ends" })).toBeVisible();
    await expect(page.getByText(AUTHORED_END, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: `End date: ${AUTHORED_END}` })).toBeVisible();
    await expect(page.getByText(SUMMARY_TITLE)).toBeVisible();
    await expect(page.getByText(DEFAULT_SPEND)).toBeHidden();
    expect(await db.submission(sessionId)).toBeNull();

    // The values the respondent typed come back with the page, the end date included.
    await expect(page.locator('input[name="q_cc_spend"]')).toHaveValue("50");

    // One press from here: every required answer is in, so the step the refusal
    // returned them to carries Submit rather than Continue.
    await fillNativeDate(page, "q_cc_end", "2026-04-01");
    await pressSubmit(page);

    expect((await db.submission(sessionId))?.contentHash).toMatch(/^[0-9a-f]{64}$/);
  } finally {
    await db.close();
  }
});

test("a JS-disabled respondent sees the portal's own sentence for a comparison with no message", async ({
  page,
}) => {
  const { comparisonsSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startWithoutJs(page, comparisonsSlug);

    await fillTo(page, { start: "2026-03-01", end: "2026-04-01" }, { budget: "100", spend: "500" });
    await submitStep(page);

    await expect(page.getByRole("heading", { name: "When cover ends" })).toBeVisible();
    await expect(page.getByText(DEFAULT_SPEND, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: `Planned spend: ${DEFAULT_SPEND}` })).toBeVisible();
    await expect(page.getByText(AUTHORED_END)).toBeHidden();
    expect(await db.submission(sessionId)).toBeNull();
  } finally {
    await db.close();
  }
});
