import { test, expect } from "./support/gates.js";
import type { Page } from "@playwright/test";

import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";
import { answerPosted, blurActive, clearText, stepServed } from "./support/kitchen-sink.js";
import { stepSubmit, submitStep } from "./support/no-js.js";

const PLATE = "Registration plate";
const NOTE = "Inspection note";
const ADD = "Add Vehicle";

const { twoStepRepeatSlug, repeatTourSlug } = readFixtures();

function card(page: Page) {
  return page.locator("fieldset[data-qcms-instance]");
}

async function start(page: Page): Promise<string> {
  await page.goto(`/f/${twoStepRepeatSlug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByRole("heading", { name: "Vehicle 1" })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2] ?? "";
}

async function fillPlate(page: Page, value: string): Promise<void> {
  const posted = answerPosted(page);
  await card(page).getByLabel(PLATE).fill(value);
  await blurActive(page);
  await posted;
}

async function continueStep(page: Page): Promise<void> {
  const served = stepServed(page);
  await page.getByTestId("primary-action").click();
  await served;
}

/**
 * Two instances, then the second step: the shape that can carry a refusal naming a view
 * that is neither the rendered one nor its step's first.
 */
async function walkToNote(page: Page): Promise<string> {
  const sessionId = await start(page);
  await waitForHydration(page);
  await fillPlate(page, "AAA111");

  const added = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/roster"),
  );
  await page.getByRole("button", { name: ADD }).click();
  expect((await added).status()).toBe(200);
  // An Add on a paginated group appends a VIEW rather than redrawing this one, so the
  // second instance is one Continue away.
  await continueStep(page);
  await expect(page.getByRole("heading", { name: "Vehicle 2" })).toBeVisible();
  await fillPlate(page, "BBB222");

  await continueStep(page);
  await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();
  const posted = answerPosted(page);
  await page.getByLabel(NOTE).fill("All sound");
  await blurActive(page);
  await posted;
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");
  return sessionId;
}

async function retractInOtherTab(
  page: Page,
  sessionId: string,
  step: number,
  label: string,
): Promise<void> {
  const other = await page.context().newPage();
  try {
    await other.goto(`/s/${sessionId}?step=${String(step)}`);
    await waitForHydration(other);
    await clearText(other, label);
  } finally {
    await other.close();
  }
}

function refusedSubmit(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/submit"),
  );
}

test("a Submit refusal lands on the refused INSTANCE's view, not its step's first", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
  const sessionId = await walkToNote(page);

  // Vehicle 2 is view index 1 of a step whose rail cursor is 0.
  await retractInOtherTab(page, sessionId, 1, PLATE);

  const refused = refusedSubmit(page);
  await page.getByTestId("primary-action").click();
  expect((await refused).status()).toBe(422);

  await expect(page.getByTestId("progress")).toHaveText(/Vehicle 2/);
  await expect(page.getByRole("heading", { name: "Vehicle 2" })).toBeVisible();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(PLATE);
  // The summary is what the respondent has to read, so it takes focus rather than the
  // heading the step change would otherwise claim (WCAG 3.3.1).
  await expect(summary).toBeFocused();
  await expect(page).not.toHaveURL(/\/done$/);
});

test("a Submit refusal on the RENDERED step says so instead of nothing", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
  const sessionId = await walkToNote(page);

  // The last step, the one Submit is pressed from: it carries no rail cursor at all.
  await retractInOtherTab(page, sessionId, 2, NOTE);

  const refused = refusedSubmit(page);
  await page.getByTestId("primary-action").click();
  expect((await refused).status()).toBe(422);

  await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(NOTE);
  await expect(page).not.toHaveURL(/\/done$/);
  // Drawn from the sweep's own set rather than re-derived: the flow state this press
  // submitted from still lists the note as answered, so re-deriving would say nothing.
  await expect(summary).toBeFocused();
});

/**
 * The form whose ONLY step holds the paginated group, so the refused view and the
 * rendered one belong to the step the rail gives no cursor for.
 */
test("a Submit refusal lands on another view of the step being rendered", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
  await page.goto(`/f/${repeatTourSlug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  const sessionId = new URL(page.url()).pathname.split("/")[2] ?? "";
  await waitForHydration(page);

  // The group opens at its minimum of three, so every view exists from the start.
  for (const [index, plate] of ["XAA111", "XBB222", "XCC333"].entries()) {
    await expect(page.getByRole("heading", { name: `Vehicle ${String(index + 1)}` })).toBeVisible();
    await fillPlate(page, plate);
    if (index < 2) await continueStep(page);
  }
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");

  // Vehicle 1 is the step's FIRST view and the respondent stands on its third.
  await retractInOtherTab(page, sessionId, 0, PLATE);

  const refused = refusedSubmit(page);
  await page.getByTestId("primary-action").click();
  expect((await refused).status()).toBe(422);

  await expect(page.getByTestId("progress")).toHaveText(/Vehicle 1/);
  await expect(page.getByRole("heading", { name: "Vehicle 1" })).toBeVisible();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(PLATE);
  await expect(summary).toBeFocused();
  await expect(page).not.toHaveURL(/\/done$/);
});

test.describe("without scripting", () => {
  test.use({ javaScriptEnabled: false });

  test("a whole-step POST refused for an earlier step's group goes back to it", async ({
    page,
  }) => {
    await start(page);
    await page.getByLabel(PLATE).fill("AAA111");
    await submitStep(page);
    await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();

    // Back to the group's step to empty it, which takes the count below its floor.
    const served = page.waitForResponse(
      (response) => response.request().isNavigationRequest() && response.status() === 200,
    );
    await page.goto(`${new URL(page.url()).pathname}?step=0`);
    await served;
    await expect(page.getByRole("heading", { name: "Vehicle 1" })).toBeVisible();
    const removed = page.waitForResponse(
      (response) => response.request().isNavigationRequest() && response.status() === 200,
    );
    await page.locator('[data-qcms-repeat-action="remove"]').first().click();
    await removed;
    await expect(card(page)).toHaveCount(0);

    // Forward to the last step and submit from there, so the refusal names a step the
    // respondent has left.
    await submitStep(page);
    await expect(page.getByRole("heading", { name: "Anything else" })).toBeVisible();
    await page.getByLabel(NOTE).fill("All sound");

    // The redirect itself, because the group's step is also the first incomplete view:
    // without an explicit cursor the fallback would serve this very page, and every
    // assertion below would pass on a build that routes nowhere.
    const posted = page.waitForResponse(
      (response) => response.request().method() === "POST" && response.status() === 303,
    );
    await submitStep(page);
    expect(new URL((await posted).headers().location, page.url()).searchParams.get("step")).toBe(
      "0",
    );

    await expect(page).not.toHaveURL(/\/done$/);
    await expect(page.getByTestId("step-notice")).toBeVisible();
    await expect(page.getByTestId("step-notice")).toHaveText(
      "One of the repeated sections does not have enough entries to submit. Add the entries it needs and try again.",
    );
    // The group's step, which is not the step the POST came from.
    await expect(page.getByRole("heading", { name: "Vehicle 1" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: ADD })).toHaveCount(1);
    await expect(stepSubmit(page)).toHaveCount(1);
  });
});
