import { test, expect } from "./support/gates.js";

import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";
import {
  KS,
  advanceToCoverStep,
  chooseFromSelect,
  chooseSingleChoice,
  clearText,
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
 * `INVALID_ANSWER` at Submit is what the batch makes reachable - a bound relative to
 * today refuses on the submit day an answer the save day accepted - and is unreachable
 * until then, so the refusal is served to the portal rather than provoked. The answer
 * on screen is the one the sweep refused, which is what the message hangs on.
 */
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
