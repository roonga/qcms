import type { Page } from "@playwright/test";

import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import { waitForHydration } from "./support/hydration.js";
import { blurActive } from "./support/kitchen-sink.js";

const FUEL = "Fuel used on the last trip, in litres";
const PLATE = "Registration plate";

/** Verbatim from `apps/api/e2e/support/fixtures/q-am-fuel.json`. */
const AUTHORED = "Give litres to two decimal places, like 42.50";

/** The kernel's own wording, which the author's replaces. */
const KERNEL = "Answer must have at most 2 decimal place(s)";

const ANSWERS_URL = /\/answers$/;

const OFF_SCALE = "12.345";
const ON_SCALE = "12.34";

async function startAuthorMessages(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("textbox", { name: PLATE })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

test("a scaled number refuses an off-scale answer in the author's words, and stores nothing", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: ANSWERS_URL });
  const { authorMessagesSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startAuthorMessages(page, authorMessagesSlug);
    await waitForHydration(page);

    const refused = page.waitForResponse(
      (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 422,
    );
    await page.getByRole("textbox", { name: FUEL }).fill(OFF_SCALE);
    await blurActive(page);
    await refused;

    await expect(page.getByText(AUTHORED)).toBeVisible();
    await expect(page.getByText(KERNEL)).toBeHidden();
    // The refusal stores nothing: no row for this question exists at all.
    expect((await db.answerRows(sessionId)).filter((r) => r.questionId === "q_am_fuel")).toEqual(
      [],
    );

    const accepted = page.waitForResponse(
      (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 200,
    );
    await page.getByRole("textbox", { name: FUEL }).fill(ON_SCALE);
    await blurActive(page);
    await accepted;

    await expect(page.getByText(AUTHORED)).toBeHidden();
    expect(String((await db.latestAnswers(sessionId)).get("q_am_fuel"))).toBe("12.34");
  } finally {
    await db.close();
  }
});

test.describe("without scripting", () => {
  test.use({ javaScriptEnabled: false });

  test("the field carries the compiled step, and the server refuses what the browser let through", async ({
    page,
  }) => {
    const { authorMessagesSlug, databaseUrl } = readFixtures();
    const db = await openDb(databaseUrl);
    try {
      const sessionId = await startAuthorMessages(page, authorMessagesSlug);

      const fuel = page.locator('input[name="q_am_fuel"]');
      await expect(fuel).toHaveAttribute("type", "number");
      await expect(fuel).toHaveAttribute("step", "0.01");
      await expect(fuel).toHaveAttribute("max", "500");

      // Posted around the browser, which would have reported the step mismatch itself.
      const response = await page.request.post(`/s/${sessionId}/step`, {
        headers: { "sec-fetch-site": "same-origin" },
        form: { __qk__q_am_fuel: "number", q_am_fuel: OFF_SCALE },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(303);

      expect((await db.answerRows(sessionId)).filter((r) => r.questionId === "q_am_fuel")).toEqual(
        [],
      );

      await page.goto(`/s/${sessionId}`);
      await expect(page.getByTestId("error-summary")).toContainText(AUTHORED);
      await expect(page.locator('[data-qcms-field="q_am_fuel"]').getByText(AUTHORED)).toBeVisible();
    } finally {
      await db.close();
    }
  });

  test("an answer on the scale is stored as typed, never padded", async ({ page }) => {
    const { authorMessagesSlug, databaseUrl } = readFixtures();
    const db = await openDb(databaseUrl);
    try {
      const sessionId = await startAuthorMessages(page, authorMessagesSlug);

      const posted = await page.request.post(`/s/${sessionId}/step`, {
        headers: { "sec-fetch-site": "same-origin" },
        form: { __qk__q_am_fuel: "number", q_am_fuel: "12.5" },
        maxRedirects: 0,
      });
      expect(posted.status()).toBe(303);
      // Stored as typed: the string is the point, 12.50 being a different stored value.
      expect(String((await db.latestAnswers(sessionId)).get("q_am_fuel"))).toBe("12.5");

      await page.goto(`/s/${sessionId}`);
      await expect(page.locator('input[name="q_am_fuel"]')).toHaveValue("12.5");
    } finally {
      await db.close();
    }
  });
});
