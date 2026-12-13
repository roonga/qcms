import type { Request } from "@playwright/test";

import { test, expect } from "./support/gates.js";

import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";
import {
  KS,
  advanceToCoverStep,
  checkOption,
  chooseFromSelect,
  chooseRadio,
  chooseSingleChoice,
  clearText,
  continueStep,
  enterDate,
  fillText,
  startKitchenSink,
} from "./support/kitchen-sink.js";

// Reached the way a respondent reaches it: a second tab on the same session retracts
// an answer the first tab believes it has, which is also how a bound relative to today
// comes to refuse one at Submit.
test("a Submit refusal lands on the step holding the failing question, scripted", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
  const { kitchenSinkSlug } = readFixtures();

  await advanceToCoverStep(page, kitchenSinkSlug);
  await chooseSingleChoice(page, "Standard");
  await chooseFromSelect(page, "q_body_type", "Wagon");
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");

  const sessionId = new URL(page.url()).pathname.split("/")[2] ?? "";
  expect(sessionId).toMatch(/^ses_/);

  const other = await page.context().newPage();
  try {
    await other.goto(`/s/${sessionId}?step=0`);
    await waitForHydration(other);
    await clearText(other, KS.fullName);
  } finally {
    await other.close();
  }

  const refused = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/submit"),
  );
  await page.getByTestId("primary-action").click();
  expect((await refused).status()).toBe(422);

  // The first step, not the one Submit was pressed on.
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: KS.fullName })).toBeVisible();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(KS.fullName);
  // The step change would otherwise land focus on the heading; the summary is what the
  // respondent has to read to learn why the press did nothing (WCAG 3.3.1).
  await expect(summary).toBeFocused();
  await expect(page).not.toHaveURL(/\/done$/);

  // Answering it again clears the refusal and the flow submits.
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/answers"),
  );
  await page.getByRole("textbox", { name: KS.fullName }).fill("Grace Hopper");
  await page.getByRole("textbox", { name: KS.fullName }).blur();
  expect((await posted).status()).toBe(200);
  await expect(summary).toHaveCount(0);
});

/**
 * The same second tab, re-entering the value that was there: the page used to keep the
 * retracted value, and the record of having posted it, so every gesture a respondent
 * reaches for was deduped away and only a different value got out (#1478).
 */
test("a Submit refusal clears the value the API no longer holds", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
  const { kitchenSinkSlug } = readFixtures();

  await advanceToCoverStep(page, kitchenSinkSlug);
  await chooseSingleChoice(page, "Standard");
  await chooseFromSelect(page, "q_body_type", "Wagon");
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");

  const sessionId = new URL(page.url()).pathname.split("/")[2] ?? "";
  const other = await page.context().newPage();
  try {
    await other.goto(`/s/${sessionId}?step=0`);
    await waitForHydration(other);
    await clearText(other, KS.fullName);
  } finally {
    await other.close();
  }

  const refused = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/submit"),
  );
  await page.getByTestId("primary-action").click();
  expect((await refused).status()).toBe(422);

  const field = page.getByRole("textbox", { name: KS.fullName });
  await expect(page.getByTestId("error-summary")).toContainText(KS.fullName);
  // Blank, because that is what the server holds: the field no longer shows an answer
  // beside a message saying it needs one.
  await expect(field).toHaveValue("");

  // The value that was there before the other tab cleared it posts like any other.
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/answers"),
  );
  await field.fill("Ada Lovelace");
  await field.blur();
  expect((await posted).status()).toBe(200);
  await expect(page.getByTestId("error-summary")).toHaveCount(0);
});

// Unreachable until a bound relative to today refuses at Submit what answer-save took,
// so the refusal is served to the portal rather than provoked.
test("a Submit refusal carries the kernel's message to the field it names", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
  const { kitchenSinkSlug } = readFixtures();

  await advanceToCoverStep(page, kitchenSinkSlug);
  await chooseSingleChoice(page, "Standard");
  await chooseFromSelect(page, "q_body_type", "Wagon");
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");

  await page.route("**/submit", async (route) => {
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({
        error: {
          code: "SUBMISSION_INVALID",
          details: {
            missingRequired: [],
            errors: [
              {
                code: "INVALID_ANSWER",
                questionId: "q_full_name",
                stepId: "stp_about",
                errors: [
                  {
                    code: "PATTERN_MISMATCH",
                    constraint: "pattern",
                    message: "Answer does not match the required format",
                  },
                ],
              },
            ],
          },
        },
      }),
    });
  });

  await page.getByTestId("primary-action").click();

  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("Answer does not match the required format");
  await expect(summary).toBeFocused();
  // Beside the field as well as in the summary, which is what `withRejection` buys.
  await expect(page.locator('[data-qcms-field="q_full_name"]')).toContainText(
    "Answer does not match the required format",
  );
});

// A refusal naming a step the rail calls not needed has no cursor to jump to, so it is
// read back the way the no-JS route reads it: with no cursor at all, which is how the
// API is asked for the first incomplete view.
test("a Submit refusal on a step the rail calls not needed lands on it", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
  const { railSlug } = readFixtures();

  await startKitchenSink(page, railSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);

  // Yes takes "Your cover" out of the flow, so "Driving history" is the last step.
  await chooseRadio(page, "Yes");
  await fillText(page, "How many?", "1");
  await checkOption(page, "Breakdown");
  // Submit on this step is what says "Your cover" has left the flow.
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");

  const sessionId = new URL(page.url()).pathname.split("/")[2] ?? "";
  const other = await page.context().newPage();
  try {
    await other.goto(`/s/${sessionId}?step=1`);
    await waitForHydration(other);
    await chooseRadio(other, "No");
  } finally {
    await other.close();
  }

  const refused = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/submit"),
  );
  await page.getByTestId("primary-action").click();
  expect((await refused).status()).toBe(422);

  // The step the first tab believed was not needed, with what it is missing.
  await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toBeFocused();
  await expect(page).not.toHaveURL(/\/done$/);
});

/**
 * The two codes that name no step: one points outside the snapshot, the other points at
 * nothing. Neither has a page to land on, and a cursor-less read of a flow with nothing
 * left serves no view, so the whole-form refusal has to stand where the respondent is.
 */
for (const code of ["UNKNOWN_QUESTION", "FLOW_EVALUATION_FAILED"] as const) {
  test(`a Submit refusal naming no step (${code}) moves nobody`, async ({ page, browserGuard }) => {
    browserGuard.expectRequestFailure({ status: 422, url: /\/submit$/ });
    const { kitchenSinkSlug } = readFixtures();

    await advanceToCoverStep(page, kitchenSinkSlug);
    await chooseSingleChoice(page, "Standard");
    await chooseFromSelect(page, "q_body_type", "Wagon");
    // Ready to submit, so the flow has nothing left and owes no view.
    await expect(page.getByTestId("primary-action")).toHaveText("Submit");

    await page.route("**/submit", async (route) => {
      await route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "SUBMISSION_INVALID",
            details: {
              missingRequired: [],
              errors: [
                code === "UNKNOWN_QUESTION"
                  ? { code, questionId: "q_not_in_this_version" }
                  : { code, message: "Flow evaluation failed" },
              ],
            },
          },
        }),
      });
    });

    const jumps: string[] = [];
    const watch = (request: Request): void => {
      if (request.method() === "GET" && request.url().includes("/step")) {
        jumps.push(request.url());
      }
    };
    page.on("request", watch);
    const refused = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname.endsWith("/submit"),
    );
    await page.getByTestId("primary-action").click();
    expect((await refused).status()).toBe(422);
    // A refusal with no field and no step puts nothing on the page, so there is no state
    // to wait for. This window is what a build that navigates needs to ask for a view,
    // and the mutation check confirms it is wide enough to catch one.
    await page.waitForTimeout(1500);
    page.off("request", watch);

    expect(jumps, "a refusal naming no step must move nobody").toEqual([]);
    await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();
    await expect(page).not.toHaveURL(/\/done$/);
  });
}
