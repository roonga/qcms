import type { Page } from "@playwright/test";

import { postsFor, watchAnswerPosts } from "./support/answer-log.js";
import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import { waitForHydration } from "./support/hydration.js";
import { blurActive } from "./support/kitchen-sink.js";

const COVER = "q_eo_cover";

const AUTHORED_EXCLUSIVE = "Pick None of these on its own.";

async function startExclusive(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("group", { name: "Which cover do you want?" })).toBeVisible();
  await waitForHydration(page);
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

function box(page: Page, label: string) {
  return page.getByRole("checkbox", { name: label });
}

/** Tick boxes and let the group's commit moment land, which is focus leaving it. */
async function tickAndCommit(page: Page, labels: readonly string[]): Promise<void> {
  const posted = page.waitForResponse(
    (r) => r.url().includes("/answers") && r.request().method() === "POST",
  );
  // The input sits under its own indicator, so the label text is what a respondent hits.
  for (const label of labels) await page.getByText(label, { exact: true }).click();
  await blurActive(page);
  await posted;
}

test("ticking the standalone answer clears the others, and the group still posts once", async ({
  page,
}) => {
  const { exclusiveOptionSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const log = watchAnswerPosts(page);
    const sessionId = await startExclusive(page, exclusiveOptionSlug);

    await tickAndCommit(page, ["Breakdown", "Windscreen", "None of these"]);

    await expect(box(page, "Breakdown")).not.toBeChecked();
    await expect(box(page, "Windscreen")).not.toBeChecked();
    await expect(box(page, "None of these")).toBeChecked();

    expect(postsFor(log, COVER)).toEqual([
      { questionId: COVER, value: ["opt_no_cover"], status: 200 },
    ]);
    expect((await db.latestAnswers(sessionId)).get(COVER)).toEqual(["opt_no_cover"]);
  } finally {
    await db.close();
  }
});

test("ticking an ordinary answer clears a ticked standalone one", async ({ page }) => {
  const { exclusiveOptionSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startExclusive(page, exclusiveOptionSlug);

    await tickAndCommit(page, ["None of these"]);
    expect((await db.latestAnswers(sessionId)).get(COVER)).toEqual(["opt_no_cover"]);

    await tickAndCommit(page, ["Hire car", "Breakdown"]);
    await expect(box(page, "None of these")).not.toBeChecked();
    expect((await db.latestAnswers(sessionId)).get(COVER)).toEqual([
      "opt_hire_car",
      "opt_breakdown",
    ]);
  } finally {
    await db.close();
  }
});

test("the standalone answer on its own satisfies a minimum of two", async ({ page }) => {
  const { exclusiveOptionSlug } = readFixtures();
  const log = watchAnswerPosts(page);
  await startExclusive(page, exclusiveOptionSlug);

  await tickAndCommit(page, ["None of these"]);
  expect(postsFor(log, COVER)).toEqual([
    { questionId: COVER, value: ["opt_no_cover"], status: 200 },
  ]);
  await expect(page.getByText(AUTHORED_EXCLUSIVE)).toBeHidden();
  await expect(page.getByText("Select at least 2 option(s)")).toBeHidden();

  await tickAndCommit(page, ["No extras"]);
  await page.getByTestId("primary-action").click();
  await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();
});
