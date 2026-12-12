import { test, expect } from "./support/gates.js";

import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";
import { NATIVE_DATE_BOX, fillNativeDate, stepSubmit, submitStep } from "./support/no-js.js";

import type { Locator, Page } from "@playwright/test";

/**
 * The suite's API runs on a pinned clock in UTC, so the day every bound below resolves
 * against is fixed and the expected dates can be written out rather than computed.
 */
const TODAY = "2026-07-20";
const YESTERDAY = "2026-07-19";
/** Ninety days after today, and the day past it. */
const WINDOW_END = "2026-10-18";
const PAST_WINDOW_END = "2026-10-19";
/** Eighteen years before today, and the day that is a day short of eighteen. */
const EIGHTEEN = "2008-07-20";
const NOT_QUITE_EIGHTEEN = "2008-07-21";

const COLLECTION = "Collection date";
const BIRTH = "Driver date of birth";
const SERVICE = "Last service date";

const TOO_LATE = "The named driver has to be at least eighteen";

function answerRefused(page: Page): Promise<unknown> {
  return page.waitForResponse(
    (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 422,
  );
}

function answerAccepted(page: Page): Promise<unknown> {
  return page.waitForResponse(
    (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 200,
  );
}

async function blurActive(page: Page): Promise<void> {
  await page.evaluate(() => {
    const el = document.activeElement;
    if (el instanceof HTMLElement) el.blur();
  });
}

/** Type an ISO day into a react-aria date group, in whatever segment order it renders. */
async function typeDate(page: Page, group: Locator, iso: string): Promise<void> {
  const [year = "", month = "", day = ""] = iso.split("-");
  const parts: Record<string, string> = { year, month, day };
  const order = await group
    .locator('[role="spinbutton"][data-type]')
    .evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset["type"] ?? ""));
  const first = group.getByRole("spinbutton", { name: new RegExp(order[0] ?? "month", "iu") });
  await first.click();
  await page.keyboard.type(order.map((part) => parts[part] ?? "").join(""));
  await expect(group.getByRole("spinbutton", { name: /month/iu })).not.toHaveText(/mm/iu);
}

async function start(page: Page, slug: string): Promise<void> {
  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("group", { name: COLLECTION })).toBeVisible();
  await waitForHydration(page);
}

/**
 * Open a date field's calendar and read the month it shows and which of its days it offers.
 * An unanswered field has no month of its own, so react-aria starts from the day the browser
 * carries and clamps it into the resolved window: the month shown is the window's far edge.
 */
async function offeredDays(
  page: Page,
  label: string,
): Promise<{ readonly month: string; readonly days: readonly number[] }> {
  const group = page.getByRole("group", { name: label });
  await group.getByRole("button", { name: /calendar/iu }).click();
  const calendar = page.getByRole("application");
  const month = (await calendar.getByRole("heading").first().textContent())?.trim() ?? "";
  const days: number[] = [];
  for (const cell of await calendar.getByRole("gridcell").all()) {
    const disabled = await cell.getAttribute("aria-disabled");
    const text = (await cell.textContent())?.trim() ?? "";
    if (disabled !== "true" && /^\d+$/u.test(text)) days.push(Number(text));
  }
  await page.keyboard.press("Escape");
  return { month, days };
}

test("a window set from today offers only the days inside it", async ({ page }) => {
  const { relativeDateSlug } = readFixtures();

  await start(page, relativeDateSlug);

  const { month, days } = await offeredDays(page, COLLECTION);
  // The window ends ninety days after the server's day, on the 18th of the month shown.
  expect(month).toContain("2026");
  expect(days).toContain(18);
  expect(days).not.toContain(19);
});

test("today itself is accepted and the day before it refused, both on the server's day", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/answers$/u });
  const { relativeDateSlug } = readFixtures();

  await start(page, relativeDateSlug);
  const group = page.getByRole("group", { name: COLLECTION });

  const accepted = answerAccepted(page);
  await typeDate(page, group, TODAY);
  await blurActive(page);
  await accepted;

  const refused = answerRefused(page);
  await typeDate(page, group, YESTERDAY);
  await blurActive(page);
  await refused;
  await expect(page.getByText(`Answer must be no earlier than ${TODAY}`)).toBeVisible();
});

test("an interval before today carries the author's own message when it is missed", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/answers$/u });
  const { relativeDateSlug } = readFixtures();

  await start(page, relativeDateSlug);
  const group = page.getByRole("group", { name: BIRTH });

  const refused = answerRefused(page);
  await typeDate(page, group, NOT_QUITE_EIGHTEEN);
  await blurActive(page);
  await refused;
  await expect(page.getByText(TOO_LATE)).toBeVisible();

  const accepted = answerAccepted(page);
  await typeDate(page, group, EIGHTEEN);
  await blurActive(page);
  await accepted;
  await expect(page.getByText(TOO_LATE)).toBeHidden();
});

test("a question with one literal bound and one from today honours both", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/answers$/u });
  const { relativeDateSlug } = readFixtures();

  await start(page, relativeDateSlug);
  const group = page.getByRole("group", { name: SERVICE });

  const accepted = answerAccepted(page);
  await typeDate(page, group, TODAY);
  await blurActive(page);
  await accepted;

  // Below the literal floor, which the relative ceiling did not displace.
  const belowFloor = answerRefused(page);
  await typeDate(page, group, "1999-12-31");
  await blurActive(page);
  await belowFloor;

  const aboveToday = answerRefused(page);
  await typeDate(page, group, "2026-07-21");
  await blurActive(page);
  await aboveToday;
});

test.describe("without scripting", () => {
  test.use({ javaScriptEnabled: false });

  test("the three boxes state no bound and the API's report carries the rule", async ({ page }) => {
    const { relativeDateSlug } = readFixtures();

    await page.goto(`/f/${relativeDateSlug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);

    // A resolved bound in an attribute would be the browser's own clock deciding (ADR-27).
    for (const name of ["q_rdb_collection_date", "q_rdb_driver_birth_date"]) {
      for (const box of [NATIVE_DATE_BOX.day, NATIVE_DATE_BOX.month, NATIVE_DATE_BOX.year]) {
        const input = page.locator(box(name));
        await expect(input).not.toHaveAttribute("min", /./u);
        await expect(input).not.toHaveAttribute("max", /./u);
      }
    }

    await fillNativeDate(page, "q_rdb_collection_date", PAST_WINDOW_END);
    await fillNativeDate(page, "q_rdb_driver_birth_date", NOT_QUITE_EIGHTEEN);
    await stepSubmit(page).click();

    const summary = page.getByTestId("error-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText(COLLECTION);
    await expect(summary).toContainText(TOO_LATE);
  });

  test("the same two answers pass once they are inside the bounds today allows", async ({
    page,
  }) => {
    const { relativeDateSlug } = readFixtures();

    await page.goto(`/f/${relativeDateSlug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);

    await fillNativeDate(page, "q_rdb_collection_date", WINDOW_END);
    await fillNativeDate(page, "q_rdb_driver_birth_date", EIGHTEEN);
    await submitStep(page);

    await expect(page.getByTestId("error-summary")).toHaveCount(0);
  });
});
