import type { Page } from "@playwright/test";

import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import {
  KS,
  checkOption,
  chooseRadio,
  continueStep,
  enterDate,
  fillText,
  startKitchenSink,
} from "./support/kitchen-sink.js";
import { fillNativeDate, pressSubmit, stepSubmit, submitStep } from "./support/no-js.js";

const INTENT = 'input[type="hidden"][name="__qintent"]';
const ANNUAL_KM = 'input[name="q_annual_km"]';

async function start(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

async function passAboutStep(page: Page): Promise<void> {
  await page.locator('input[name="q_full_name"]').fill("Ada Lovelace");
  await fillNativeDate(page, "q_dob", "1990-05-17");
  await submitStep(page);
  await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
}

test.describe("without scripting", () => {
  test.use({ javaScriptEnabled: false });

  test("a Continue that answers the last required question lands on the optional last step", async ({
    page,
  }) => {
    const { optionalLastStepSlug, databaseUrl } = readFixtures();
    const db = await openDb(databaseUrl);
    try {
      const sessionId = await start(page, optionalLastStepSlug);
      await passAboutStep(page);

      await expect(stepSubmit(page)).toHaveText("Continue");
      await expect(page.locator(INTENT)).toHaveValue("continue");
      await page.getByText("No", { exact: true }).click();
      await page.getByText("Breakdown", { exact: true }).click();
      await submitStep(page);

      await expect(page).not.toHaveURL(/\/done/);
      await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();
      await expect(page.locator(ANNUAL_KM)).toBeVisible();
      await expect(page.locator(INTENT)).toHaveValue("submit");
      expect(await db.submission(sessionId)).toBeNull();

      await page.locator(ANNUAL_KM).fill("12000");
      await pressSubmit(page);
      expect((await db.latestAnswers(sessionId)).get("q_annual_km")).toBe(12000);
    } finally {
      await db.close();
    }
  });

  test("a refused optional answer keeps the respondent on the step it was posted from", async ({
    page,
  }) => {
    const { kitchenSinkSlug, databaseUrl } = readFixtures();
    const db = await openDb(databaseUrl);
    try {
      const sessionId = await start(page, kitchenSinkSlug);
      await passAboutStep(page);
      // Breakdown reveals the optional detail question, left blank, so the cursor-less
      // serve would pick this earlier step over the refused one.
      await page.getByText("No", { exact: true }).click();
      await page.getByText("Breakdown", { exact: true }).click();
      await submitStep(page);
      await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();

      await page.getByText("Standard", { exact: true }).click();
      await page.locator('select[name="q_body_type"]').selectOption("opt_wagon");
      const km = page.locator(ANNUAL_KM);
      await km.evaluate((node) => {
        node.removeAttribute("max");
      });
      await km.fill("200000");
      await submitStep(page);

      await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();
      await expect(page.getByTestId("error-summary")).toBeVisible();
      await expect(page.locator('[data-qcms-field="q_annual_km"] [aria-invalid="true"]')).toHaveCount(
        1,
      );
      await expect(km).toHaveValue("200000");
      expect((await db.latestAnswers(sessionId)).has("q_annual_km")).toBe(false);
      expect(await db.submission(sessionId)).toBeNull();
    } finally {
      await db.close();
    }
  });
});

test("the scripted flow posts no intent and keeps its own Continue and Submit", async ({
  page,
}) => {
  const { optionalLastStepSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    await startKitchenSink(page, optionalLastStepSlug);
    const sessionId = new URL(page.url()).pathname.split("/")[2] ?? "";
    await expect(page.locator(INTENT)).toHaveCount(0);
    const stepPosts: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname.endsWith("/step")) {
        stepPosts.push(request.url());
      }
    });

    await fillText(page, KS.fullName, "Ada Lovelace");
    await enterDate(page, "05171990");
    await continueStep(page);
    await chooseRadio(page, "No");
    await checkOption(page, "Breakdown");
    await continueStep(page);

    await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();
    await expect(page.getByTestId("primary-action")).toHaveText("Submit");
    expect(await db.submission(sessionId)).toBeNull();
    await page.getByTestId("primary-action").click();
    await page.waitForURL(/\/done/);
    expect(stepPosts).toEqual([]);
  } finally {
    await db.close();
  }
});
