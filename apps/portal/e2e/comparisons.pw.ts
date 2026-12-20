import type { Page } from "@playwright/test";

import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import { waitForHydration } from "./support/hydration.js";
import {
  answerPosted,
  blurActive,
  continueStep,
  dateParts,
  dateSegmentOrder,
} from "./support/kitchen-sink.js";

// A comparison is refused at Submit and nowhere else (ADR-47), so every assertion here
// is about the press that ends the form and where it sends the respondent.

const CC = {
  start: "Start date",
  end: "End date",
  budget: "Budget",
  spend: "Planned spend",
} as const;

const AUTHORED_END = "The end date must be on or after the start date.";

/** The portal's own sentence for `lte`, naming the other question by its label. */
const DEFAULT_SPEND = "This must be no more than Budget.";

const SUMMARY_TITLE = "Please fix the following before continuing";

const SUBMIT_URL = /\/submit$/;

/** The message at the control, which the summary repeats as a link (WCAG 3.3.1). */
function fieldMessage(page: Page, message: string) {
  return page.getByText(message, { exact: true });
}

function summaryLink(page: Page, label: string, message: string) {
  return page.getByRole("link", { name: `${label}: ${message}` });
}

async function startComparisons(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("group", { name: CC.start })).toBeVisible();
  await waitForHydration(page);
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

/** The kitchen sink's date typing, by group name, so both dates can be filled. */
async function enterDateInto(page: Page, groupName: string, digits: string): Promise<void> {
  const recorded = answerPosted(page);
  const group = page.getByRole("group", { name: groupName });
  const order = await dateSegmentOrder(group);
  const parts = dateParts(digits);
  await group.getByRole("spinbutton", { name: new RegExp(order[0] ?? "month", "i") }).click();
  await page.keyboard.type(order.map((part) => parts[part]).join(""));
  await expect(group.getByRole("spinbutton", { name: /year/i })).not.toHaveText(/yyyy/i);
  await blurActive(page);
  await recorded;
}

async function fillNumber(page: Page, name: string, value: string): Promise<void> {
  const recorded = answerPosted(page);
  const box = page.getByRole("textbox", { name });
  await box.click();
  await box.fill("");
  await box.pressSequentially(value);
  await blurActive(page);
  await recorded;
}

/** Steps one and two, leaving the respondent on the last step with Submit showing. */
async function fillTo(
  page: Page,
  dates: { readonly start: string; readonly end: string },
  amounts: { readonly budget: string; readonly spend: string },
): Promise<void> {
  await enterDateInto(page, CC.start, dates.start);
  await continueStep(page);

  await expect(page.getByRole("heading", { name: "When cover ends" })).toBeVisible();
  await enterDateInto(page, CC.end, dates.end);
  await fillNumber(page, CC.budget, amounts.budget);
  await fillNumber(page, CC.spend, amounts.spend);
  await continueStep(page);

  await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");
}

test("an end date before its start date is refused at Submit, on the end date's step", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: SUBMIT_URL });
  const { comparisonsSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startComparisons(page, comparisonsSlug);

    // Nothing is said about the pair until Submit: both answers are saved as typed.
    await fillTo(page, { start: "03012026", end: "02012026" }, { budget: "100", spend: "50" });
    await expect(page.getByText(AUTHORED_END)).toBeHidden();
    expect((await db.latestAnswers(sessionId)).get("q_cc_end")).toBe("2026-02-01");

    await page.getByTestId("primary-action").click();

    // Back to the end date's step, which is where the author's message belongs.
    await expect(page.getByRole("heading", { name: "When cover ends" })).toBeVisible();
    await expect(fieldMessage(page, AUTHORED_END)).toBeVisible();
    await expect(summaryLink(page, CC.end, AUTHORED_END)).toBeVisible();
    await expect(page.getByText(SUMMARY_TITLE)).toBeVisible();
    await expect(page.getByText(DEFAULT_SPEND)).toBeHidden();
    expect(await db.submission(sessionId)).toBeNull();

    // The pair, not the field: correcting the end date clears it and the form submits.
    await enterDateInto(page, CC.end, "04012026");
    await expect(page.getByText(AUTHORED_END)).toBeHidden();
    await continueStep(page);
    await page.getByTestId("primary-action").click();
    await page.waitForURL(/\/done/);

    expect((await db.submission(sessionId))?.contentHash).toMatch(/^[0-9a-f]{64}$/);
  } finally {
    await db.close();
  }
});

test("a form with two comparisons reports the one that failed, in the portal's own words", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: SUBMIT_URL });
  const { comparisonsSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startComparisons(page, comparisonsSlug);

    await fillTo(page, { start: "03012026", end: "04012026" }, { budget: "100", spend: "500" });

    await page.getByTestId("primary-action").click();

    await expect(page.getByRole("heading", { name: "When cover ends" })).toBeVisible();
    await expect(fieldMessage(page, DEFAULT_SPEND)).toBeVisible();
    await expect(summaryLink(page, CC.spend, DEFAULT_SPEND)).toBeVisible();
    await expect(page.getByText(AUTHORED_END)).toBeHidden();
    expect(await db.submission(sessionId)).toBeNull();

    await fillNumber(page, CC.spend, "50");
    await continueStep(page);
    await page.getByTestId("primary-action").click();
    await page.waitForURL(/\/done/);

    const latest = await db.latestAnswers(sessionId);
    expect(latest.get("q_cc_spend")).toBe(50);
    expect(latest.get("q_cc_budget")).toBe(100);
  } finally {
    await db.close();
  }
});
