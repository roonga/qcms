import type { Page } from "@playwright/test";

import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import { countStepPosts, submitStep } from "./support/no-js.js";

test.use({ javaScriptEnabled: false });

const COVER = "q_eo_cover";
const EXTRAS = "q_eo_extras";

const AUTHORED_EXCLUSIVE = "Pick None of these on its own.";

/** The kernel's own wording, verbatim from `packages/core/src/validate-answer.ts`. */
const KERNEL_EXCLUSIVE = "That option has to be selected on its own";

function boxes(page: Page, questionId: string) {
  return page.locator(`input[type="checkbox"][name="${questionId}"]`);
}

async function startWithoutJs(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("heading", { name: "Cover and extras" })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

test("the whole-step post is refused, and the message lands on the group", async ({ page }) => {
  const { exclusiveOptionSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startWithoutJs(page, exclusiveOptionSlug);
    const postCount = countStepPosts(page);

    // No scripting, so nothing clears the others: the browser sends the combination.
    await page.getByText("Breakdown", { exact: true }).click();
    await page.getByText("None of these", { exact: true }).click();
    await page.getByText("No extras", { exact: true }).click();
    await expect(boxes(page, COVER).nth(0)).toBeChecked();
    await expect(boxes(page, COVER).nth(3)).toBeChecked();

    await submitStep(page);
    expect(postCount(), "the browser must have let the combination through").toBe(1);

    await expect(page.getByRole("heading", { name: "Cover and extras" })).toBeVisible();
    const group = page.locator(`[data-qcms-field="${COVER}"]`);
    await expect(group.getByText(AUTHORED_EXCLUSIVE)).toBeVisible();

    const summary = page.getByTestId("error-summary");
    await expect(summary).toBeVisible();
    await expect(summary.getByRole("link").filter({ hasText: AUTHORED_EXCLUSIVE })).toBeVisible();

    // The refused step comes back with both ticks intact, so the respondent can see what to undo.
    await expect(boxes(page, COVER).nth(0)).toBeChecked();
    await expect(boxes(page, COVER).nth(3)).toBeChecked();

    expect((await db.latestAnswers(sessionId)).has(COVER), "a refused answer stores nothing").toBe(
      false,
    );
  } finally {
    await db.close();
  }
});

test("a group with no authored message shows the kernel's own", async ({ page }) => {
  const { exclusiveOptionSlug } = readFixtures();
  await startWithoutJs(page, exclusiveOptionSlug);

  await page.getByText("None of these", { exact: true }).click();
  await page.getByText("Tow bar", { exact: true }).click();
  await page.getByText("No extras", { exact: true }).click();
  await submitStep(page);

  await expect(page.getByRole("heading", { name: "Cover and extras" })).toBeVisible();
  const group = page.locator(`[data-qcms-field="${EXTRAS}"]`);
  await expect(group.getByText(KERNEL_EXCLUSIVE)).toBeVisible();
});

test("the standalone answer on its own passes a minimum of two and the step advances", async ({
  page,
}) => {
  const { exclusiveOptionSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startWithoutJs(page, exclusiveOptionSlug);

    await page.getByText("None of these", { exact: true }).click();
    await page.getByText("No extras", { exact: true }).click();
    await submitStep(page);

    await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();
    expect((await db.latestAnswers(sessionId)).get(COVER)).toEqual(["opt_no_cover"]);
  } finally {
    await db.close();
  }
});
