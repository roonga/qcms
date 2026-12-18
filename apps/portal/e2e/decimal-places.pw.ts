import type { Page } from "@playwright/test";

import { postsFor, watchAnswerPosts } from "./support/answer-log.js";
import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import { waitForHydration } from "./support/hydration.js";
import { blurActive } from "./support/kitchen-sink.js";

const FUEL = "Fuel used on the last trip, in litres";
const PLATE = "Registration plate";

/** Verbatim from `apps/api/e2e/support/fixtures/q-am-fuel.json`. */
const AUTHORED = "Give litres to two decimal places, like 42.50";

const OFF_SCALE = "12.345";

async function startAuthorMessages(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("textbox", { name: PLATE })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

function fuelRows(rows: readonly { readonly questionId: string }[]) {
  return rows.filter((row) => row.questionId === "q_am_fuel");
}

test("the scripted field snaps a typed value onto the scale, so nothing is refused", async ({
  page,
}) => {
  const { authorMessagesSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startAuthorMessages(page, authorMessagesSlug);
    await waitForHydration(page);
    const log = watchAnswerPosts(page);

    const posted = page.waitForResponse(
      (r) => r.url().includes("/answers") && r.request().method() === "POST",
    );
    await page.getByRole("textbox", { name: FUEL }).fill(OFF_SCALE);
    await blurActive(page);
    await posted;

    // The nearest two-place value, whichever way the step rounds a third digit of 5.
    await expect(page.getByRole("textbox", { name: FUEL })).toHaveValue(/^12\.3[45]$/);
    const posts = postsFor(log, "q_am_fuel");
    expect(posts).toHaveLength(1);
    // What left the page was on the scale, so no refusal was ever provoked.
    expect(posts.map((post) => post.status)).toEqual([200]);
    expect(String(posts[0]?.value)).toMatch(/^12\.3[45]$/);
    await expect(page.getByText(AUTHORED)).toBeHidden();
    expect(String((await db.latestAnswers(sessionId)).get("q_am_fuel"))).toMatch(/^12\.3[45]$/);
  } finally {
    await db.close();
  }
});

test("the scripted step shows the author's wording when the server refuses the scale", async ({
  page,
  browserGuard,
}) => {
  const { authorMessagesSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    browserGuard.expectRequestFailure({ status: 422, url: /\/answers$/ });
    const sessionId = await startAuthorMessages(page, authorMessagesSlug);
    await waitForHydration(page);

    // The field snaps what the respondent types, so only a rewritten body puts an
    // off-scale value on the wire, which is what another client would send.
    await page.route("**/answers", async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      const body = JSON.parse(request.postData() || "{}") as { questionId?: string };
      if (body.questionId !== "q_am_fuel") return route.fallback();
      await route.continue({ postData: { ...body, value: 12.345 } });
    });

    const refused = page.waitForResponse(
      (r) => r.url().includes("/answers") && r.request().method() === "POST",
    );
    await page.getByRole("textbox", { name: FUEL }).fill("12.34");
    await blurActive(page);
    expect((await refused).status()).toBe(422);

    await expect(page.getByText(AUTHORED, { exact: true })).toBeVisible();
    expect(fuelRows(await db.answerRows(sessionId))).toEqual([]);
  } finally {
    await db.close();
  }
});

test("a comma is refused with its own message, never read as a group separator", async ({
  page,
}) => {
  const { authorMessagesSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startAuthorMessages(page, authorMessagesSlug);
    await waitForHydration(page);
    const log = watchAnswerPosts(page);

    const fuel = page.getByRole("textbox", { name: FUEL });
    await fuel.fill("12,5");
    await blurActive(page);

    await expect(page.getByText("Use a full stop for the decimal point")).toBeVisible();
    await expect(fuel).toHaveAttribute("aria-invalid", "true");
    await expect(fuel).not.toHaveValue("125");
    expect(postsFor(log, "q_am_fuel")).toEqual([]);

    const posted = page.waitForResponse(
      (r) => r.url().includes("/answers") && r.request().method() === "POST",
    );
    await fuel.fill("12.5");
    await blurActive(page);
    await posted;
    await expect(page.getByText("Use a full stop for the decimal point")).toBeHidden();
    expect(String((await db.latestAnswers(sessionId)).get("q_am_fuel"))).toBe("12.5");
  } finally {
    await db.close();
  }
});

// The crafted post leaves the page's own request log alone, so no browser request
// failure is declared here: the refusal never reaches the document.
test("an off-scale answer another client sends is refused, and stored nowhere", async ({
  page,
}) => {
  const { authorMessagesSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await startAuthorMessages(page, authorMessagesSlug);

    const refused = await page.request.post(`/s/${sessionId}/answers`, {
      headers: { "sec-fetch-site": "same-origin" },
      data: { questionId: "q_am_fuel", value: 12.345, step: 0 },
    });

    expect(refused.status()).toBe(422);
    // The refusal names the constraint the client resolves the author's message from,
    // and never echoes the value.
    const body = (await refused.json()) as {
      error?: { details?: { errors?: { code?: string; constraint?: string }[] } };
    };
    expect(body.error?.details?.errors).toEqual([
      expect.objectContaining({ code: "TOO_MANY_DECIMAL_PLACES", constraint: "decimalPlaces" }),
    ]);
    expect(await refused.text()).not.toContain("12.345");
    expect(fuelRows(await db.answerRows(sessionId))).toEqual([]);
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
      expect(fuelRows(await db.answerRows(sessionId))).toEqual([]);

      await page.goto(`/s/${sessionId}`);
      // The author's wording in both places the re-render carries it.
      await expect(page.getByTestId("error-summary")).toContainText(AUTHORED);
      await expect(page.getByText(AUTHORED, { exact: true })).toBeVisible();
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
