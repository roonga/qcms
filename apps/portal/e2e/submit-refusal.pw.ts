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
