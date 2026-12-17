import type { Page } from "@playwright/test";

import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import { waitForHydration } from "./support/hydration.js";

const TERMS = "Terms of service";
const TERMS_BOX = "I agree to the terms of service";
const PRIVACY_BOX = "I have read the privacy notice";
const MARKETING = "May we send you offers?";

async function start(page: Page, slug: string): Promise<string> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

function termsBox(page: Page) {
  return page.getByRole("group", { name: TERMS }).getByRole("checkbox", { name: TERMS_BOX });
}

/* The vendored Checkbox draws its box as a div over the input, so a click on the input is
   intercepted. A respondent clicks the wording, which is what this does. */
function toggle(page: Page, boxLabel: string) {
  return page.getByText(boxLabel, { exact: true }).click();
}

test("a consent question is one checkbox inside a named group, never a Yes and No pair", async ({
  page,
}) => {
  const { consentSlug } = readFixtures();
  await start(page, consentSlug);
  await waitForHydration(page);

  const group = page.getByRole("group", { name: TERMS });
  await expect(group).toBeVisible();
  await expect(group.getByRole("checkbox")).toHaveCount(1);
  await expect(termsBox(page)).not.toBeChecked();
  await expect(group).toContainText("Your data is kept for seven years and is never sold.");

  // The ordinary yes-or-no question on the same step still gets its radio pair.
  const marketing = page.getByRole("radiogroup", { name: MARKETING });
  await expect(marketing.getByRole("radio")).toHaveCount(2);
});

test("the hydrated box is required to assistive technology but not invalid on arrival", async ({
  page,
}) => {
  const { consentSlug } = readFixtures();
  await start(page, consentSlug);
  await waitForHydration(page);

  const box = termsBox(page);
  await expect(box).toHaveAttribute("aria-required", "true");
  await expect(box).not.toHaveAttribute("required", "");
  expect(await box.evaluate((input) => input.matches(":invalid"))).toBe(false);
});

/** The input is visually hidden, so the ring a sighted keyboard user sees is on the drawn box. */
async function ringOfFocused(page: Page) {
  return page.evaluate(() => {
    const input = document.activeElement;
    const box = input?.closest("label")?.querySelector(":scope > div");
    if (!(input instanceof HTMLInputElement) || !(box instanceof HTMLElement)) return undefined;
    const style = getComputedStyle(box);
    return {
      type: input.type,
      width: Number.parseFloat(style.outlineWidth),
      style: style.outlineStyle,
    };
  });
}

async function tabUntil(page: Page, type: string): Promise<void> {
  for (let presses = 0; presses < 40; presses += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() =>
      document.activeElement instanceof HTMLInputElement ? document.activeElement.type : "",
    );
    if (focused === type) return;
  }
  throw new Error(`Tab never reached a ${type}`);
}

test("a checkbox and a radio reached by Tab show a focus ring on the box", async ({ page }) => {
  const { consentSlug } = readFixtures();
  await start(page, consentSlug);
  await waitForHydration(page);

  await page.getByRole("heading", { name: "Before you start" }).click();
  await tabUntil(page, "checkbox");
  const checkbox = await ringOfFocused(page);
  expect(checkbox?.style).toBe("solid");
  expect(checkbox?.width).toBeGreaterThanOrEqual(2);

  await tabUntil(page, "radio");
  const radio = await ringOfFocused(page);
  expect(radio?.style).toBe("solid");
  expect(radio?.width).toBeGreaterThanOrEqual(2);
});

test.describe("a box reached by Tab without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("still shows the ring", async ({ page }) => {
    const { consentSlug } = readFixtures();
    await start(page, consentSlug);

    await page.getByRole("heading", { name: "Before you start" }).click();
    await tabUntil(page, "checkbox");
    const checkbox = await ringOfFocused(page);
    expect(checkbox?.style).toBe("solid");
    expect(checkbox?.width).toBeGreaterThanOrEqual(2);
  });
});

test("ticking records true and unticking retracts it, never recording false", async ({ page }) => {
  const { consentSlug, databaseUrl } = readFixtures();
  const db = await openDb(databaseUrl);
  try {
    const sessionId = await start(page, consentSlug);
    await waitForHydration(page);

    const recorded = page.waitForResponse(
      (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 200,
    );
    await toggle(page, TERMS_BOX);
    await recorded;
    await expect(termsBox(page)).toBeChecked();

    const retracted = page.waitForResponse(
      (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 200,
    );
    await toggle(page, TERMS_BOX);
    await retracted;
    await expect(termsBox(page)).not.toBeChecked();

    const rows = (await db.answerRows(sessionId)).filter((r) => r.questionId === "q_cs_terms");
    expect(rows.map((r) => [r.value, r.retracted])).toEqual([
      [true, false],
      [null, true],
    ]);
    expect((await db.latestAnswers(sessionId)).has("q_cs_terms")).toBe(false);
  } finally {
    await db.close();
  }
});

test("an unticked box blocks Continue and the summary carries the author's own wording", async ({
  page,
}) => {
  const { consentSlug } = readFixtures();
  await start(page, consentSlug);
  await waitForHydration(page);

  await page.getByTestId("primary-action").click();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("We cannot start the quote until you agree to the terms");
  // The question with no authored message falls back on the kernel's sentence.
  await expect(summary).toContainText("You must agree to continue.");
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the box still submits unticked, and the server refuses the step", async ({ page }) => {
    const { consentSlug, databaseUrl } = readFixtures();
    const db = await openDb(databaseUrl);
    try {
      const sessionId = await start(page, consentSlug);

      const box = termsBox(page);
      await expect(box).toHaveAttribute("aria-required", "true");
      // ARIA, not native: a browser that refused the submit would leave a respondent who
      // has agreed and then unticked unable to post the retraction (ADR-33).
      await expect(box).not.toHaveAttribute("required", "");

      await toggle(page, PRIVACY_BOX);
      await toggle(page, "Yes, send me offers");
      await page.getByTestId("step-card").locator('form button[type="submit"]').first().click();

      await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
      const summary = page.getByTestId("error-summary");
      await expect(summary).toBeVisible();
      await expect(summary).toContainText("We cannot start the quote until you agree to the terms");

      // Agreement is kept across the round trip, and the unticked one recorded nothing.
      await expect(page.getByRole("checkbox", { name: PRIVACY_BOX })).toBeChecked();
      const latest = await db.latestAnswers(sessionId);
      expect(latest.get("q_cs_privacy")).toBe(true);
      expect(latest.has("q_cs_terms")).toBe(false);
      expect((await db.answerRows(sessionId)).some((r) => r.questionId === "q_cs_terms")).toBe(
        false,
      );
    } finally {
      await db.close();
    }
  });

  test("a crafted false is refused and never recorded as agreement", async ({ page }) => {
    const { consentSlug, databaseUrl } = readFixtures();
    const db = await openDb(databaseUrl);
    try {
      const sessionId = await start(page, consentSlug);

      // The box's own wire value is the only agreement, so post the step as the browser
      // would but with a forged one, carrying every hidden field the form renders.
      const form = page.getByTestId("step-card").locator("form").first();
      const action = await form.getAttribute("action");
      expect(action, "the no-JS form posts to its own step").not.toBeNull();

      const hidden = form.locator('input[type="hidden"]');
      const fields: Record<string, string> = {};
      for (let i = 0; i < (await hidden.count()); i += 1) {
        const name = await hidden.nth(i).getAttribute("name");
        if (name !== null) fields[name] = (await hidden.nth(i).getAttribute("value")) ?? "";
      }
      fields["q_cs_terms"] = "false";
      // A genuine agreement on the other box in the same post. Without it a refusal by
      // the origin belt would satisfy every assertion below without the decoder running.
      fields["q_cs_privacy"] = "true";

      const posted = await page.request.post(new URL(action ?? "", page.url()).toString(), {
        // The origin belt refuses a post carrying neither header, which would redirect
        // ahead of the decoder this test exists to exercise.
        headers: { origin: new URL(page.url()).origin },
        form: fields,
      });
      expect(posted.ok() || posted.status() === 422).toBe(true);

      const latest = await db.latestAnswers(sessionId);
      // The positive control: the post reached the decoder rather than being turned away.
      expect(latest.get("q_cs_privacy")).toBe(true);

      const rows = (await db.answerRows(sessionId)).filter((r) => r.questionId === "q_cs_terms");
      expect(rows.some((r) => r.value === true)).toBe(false);
      expect(latest.has("q_cs_terms")).toBe(false);
    } finally {
      await db.close();
    }
  });

  test("unticking an agreed box posts a retraction rather than a false", async ({ page }) => {
    const { consentSlug, databaseUrl } = readFixtures();
    const db = await openDb(databaseUrl);
    try {
      const sessionId = await start(page, consentSlug);
      const submit = page.getByTestId("step-card").locator('form button[type="submit"]').first();

      // The marketing radios keep their native `required`, so a blank one has the browser
      // refuse the submit and nothing posts. Privacy stays unticked on purpose: the server
      // then refuses the step, and the flow stays here, where the retraction is posted.
      await toggle(page, "Yes, send me offers");

      await toggle(page, TERMS_BOX);
      await submit.click();
      await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
      expect((await db.latestAnswers(sessionId)).get("q_cs_terms")).toBe(true);

      await toggle(page, TERMS_BOX);
      await submit.click();
      await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();

      const rows = (await db.answerRows(sessionId)).filter((r) => r.questionId === "q_cs_terms");
      expect(rows.map((r) => [r.value, r.retracted])).toEqual([
        [true, false],
        [null, true],
      ]);
      expect(rows.some((r) => r.value === false)).toBe(false);
    } finally {
      await db.close();
    }
  });
});
